import type {
  ForgotPasswordRequest,
  LoginRequest,
  RegisterRequest,
  ResetPasswordRequest,
} from '@event-platform/shared';
import type { Clock } from '../../lib/clock.js';
import { generateToken, hashToken } from '../../lib/crypto.js';
import { Errors, prismaErrorCode } from '../../lib/errors.js';
import type { Logger } from '../../lib/logger.js';
import {
  hashPassword,
  passwordNeedsRehash,
  verifyDummyPassword,
  verifyPassword,
} from '../../lib/password.js';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import type { AuthUser } from '../../types/request.js';
import { recordAudit } from '../audit/audit.service.js';
import type { Mailer } from './mailer.js';
import type { IssuedSession, SessionService } from './session.service.js';

export const EMAIL_VERIFICATION_TTL_MS = 24 * 3_600_000;
export const PASSWORD_RESET_TTL_MS = 30 * 60_000;
/** A link the operator hands over: the person may only read the message hours later. */
export const OPERATOR_RESET_TTL_MS = 24 * 3_600_000;

export interface RequestMeta {
  ipAddress?: string | undefined;
  userAgent?: string | undefined;
  requestId: string;
}

export interface AuthServiceOptions {
  appBaseUrl: string;
  loginMaxFailedAttempts: number;
  loginLockoutMs: number;
  /** off: nothing is sent, and no link is made that nobody would receive. */
  emailDelivery: 'off' | 'log';
}

type TokenType = 'EMAIL_VERIFICATION' | 'PASSWORD_RESET';

const AUTH_USER_SELECT = {
  id: true,
  email: true,
  displayName: true,
  emailVerifiedAt: true,
  platformRole: true,
  createdAt: true,
} as const;

export class AuthService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly sessions: SessionService,
    private readonly mailer: Mailer,
    private readonly logger: Logger,
    private readonly options: AuthServiceOptions,
    private readonly clock: Clock,
  ) {}

  /**
   * Registration never reveals whether the email exists: the caller always gets 202.
   * The password is hashed in both branches so timing does not reveal it either.
   */
  async register(input: RegisterRequest, meta: RequestMeta): Promise<void> {
    const passwordHash = await hashPassword(input.password);
    const existing = await this.prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
    if (existing) {
      await this.handleDuplicateRegistration(existing.id, input.email, meta);
      return;
    }
    let userId: string;
    try {
      const user = await this.prisma.user.create({
        data: { email: input.email, displayName: input.displayName, passwordHash },
        select: { id: true },
      });
      userId = user.id;
    } catch (error) {
      // Lost a race with a concurrent registration for the same email: behave like a duplicate.
      if (prismaErrorCode(error) === 'P2002') {
        const winner = await this.prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
        if (winner) await this.handleDuplicateRegistration(winner.id, input.email, meta);
        return;
      }
      throw error;
    }
    await recordAudit(this.prisma, {
      action: 'auth.register',
      actorUserId: userId,
      targetType: 'user',
      targetId: userId,
      ipAddress: meta.ipAddress ?? null,
      requestId: meta.requestId,
    });
    if (!input.forBusiness && this.options.emailDelivery !== 'off') await this.sendVerificationEmail(userId, input.email);
  }

  private async handleDuplicateRegistration(userId: string, email: string, meta: RequestMeta) {
    await recordAudit(this.prisma, {
      action: 'auth.register.duplicate',
      targetType: 'user',
      targetId: userId,
      ipAddress: meta.ipAddress ?? null,
      requestId: meta.requestId,
    });
    if (this.options.emailDelivery === 'off') return;
    await this.mailer.send({
      kind: 'REGISTRATION_ATTEMPT',
      to: email,
      subject: 'Someone tried to create an account with your email',
      text: 'If this was you, sign in or reset your password instead. Otherwise you can ignore this email.',
    });
  }

  async login(input: LoginRequest, meta: RequestMeta): Promise<{ user: AuthUser; session: IssuedSession }> {
    const now = this.clock();
    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
      select: { ...AUTH_USER_SELECT, passwordHash: true, status: true, lockedUntil: true },
    });

    const fail = async (reason: string, userId?: string): Promise<never> => {
      await recordAudit(this.prisma, {
        action: 'auth.login.failed',
        actorUserId: null,
        targetType: userId ? 'user' : null,
        targetId: userId ?? null,
        metadata: { reason },
        ipAddress: meta.ipAddress ?? null,
        requestId: meta.requestId,
      });
      throw Errors.invalidCredentials();
    };

    if (!user) {
      await verifyDummyPassword(input.password);
      return fail('unknown_email');
    }
    if (user.lockedUntil && user.lockedUntil.getTime() > now.getTime()) {
      await verifyDummyPassword(input.password);
      return fail('locked', user.id);
    }
    const passwordOk = await verifyPassword(user.passwordHash, input.password);
    if (user.status !== 'ACTIVE') return fail('suspended', user.id);
    if (!passwordOk) {
      await this.registerFailedAttempt(user.id, now);
      return fail('bad_password', user.id);
    }

    const updates: Prisma.UserUpdateInput = { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now };
    if (passwordNeedsRehash(user.passwordHash)) updates.passwordHash = await hashPassword(input.password);
    // One transaction (one WAL flush) for the three login writes; they also succeed or fail together,
    // so a session never exists without its audit record.
    const session = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: updates });
      const issued = await this.sessions.create(user.id, meta, tx);
      await recordAudit(tx, {
        action: 'auth.login.succeeded',
        actorUserId: user.id,
        targetType: 'session',
        targetId: issued.sessionId,
        ipAddress: meta.ipAddress ?? null,
        requestId: meta.requestId,
      });
      return issued;
    });
    const { passwordHash: _ph, status: _s, lockedUntil: _l, ...authUser } = user;
    return { user: authUser, session };
  }

  /** Atomic increment; locks the account when the threshold is reached. */
  private async registerFailedAttempt(userId: string, now: Date): Promise<void> {
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
    if (updated.failedLoginCount >= this.options.loginMaxFailedAttempts) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { failedLoginCount: 0, lockedUntil: new Date(now.getTime() + this.options.loginLockoutMs) },
      });
      this.logger.warn({ userId }, 'account locked after repeated failed logins');
    }
  }

  async logout(auth: { sessionId: string; userId: string }, meta: RequestMeta): Promise<void> {
    await this.sessions.revoke(auth.sessionId);
    await recordAudit(this.prisma, {
      action: 'auth.logout',
      actorUserId: auth.userId,
      targetType: 'session',
      targetId: auth.sessionId,
      ipAddress: meta.ipAddress ?? null,
      requestId: meta.requestId,
    });
  }

  async verifyEmail(token: string, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const userId = await this.consumeToken(tx, token, 'EMAIL_VERIFICATION');
      await tx.user.updateMany({
        where: { id: userId, emailVerifiedAt: null },
        data: { emailVerifiedAt: this.clock() },
      });
      await recordAudit(tx, {
        action: 'auth.email.verified',
        actorUserId: userId,
        targetType: 'user',
        targetId: userId,
        ipAddress: meta.ipAddress ?? null,
        requestId: meta.requestId,
      });
    });
  }

  async resendVerification(user: AuthUser): Promise<void> {
    if (user.emailVerifiedAt) return;
    await this.sendVerificationEmail(user.id, user.email);
  }

  async forgotPassword(input: ForgotPasswordRequest, meta: RequestMeta): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true, email: true, status: true },
    });
    if (!user || user.status !== 'ACTIVE') return;
    const token = await this.issueToken(user.id, 'PASSWORD_RESET', PASSWORD_RESET_TTL_MS);
    await recordAudit(this.prisma, {
      action: 'auth.password.reset_requested',
      targetType: 'user',
      targetId: user.id,
      ipAddress: meta.ipAddress ?? null,
      requestId: meta.requestId,
    });
    const link = this.resetLink(token);
    await this.mailer.send({
      kind: 'PASSWORD_RESET',
      to: user.email,
      subject: 'Reset your password',
      text: `Use this link within 30 minutes to reset your password: ${link}`,
      link,
    });
  }

  /**
   * For the operator (scripts/reset-link.ts), while the platform sends no email: a link with which one person can
   * choose a new password, once, within a day. Null when there is no active account with that address.
   */
  async createResetLink(address: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({ where: { email: address.trim().toLowerCase() }, select: { id: true, status: true } });
    if (user?.status !== 'ACTIVE') return null;
    const token = await this.issueToken(user.id, 'PASSWORD_RESET', OPERATOR_RESET_TTL_MS);
    await recordAudit(this.prisma, { action: 'auth.password.reset_requested', targetType: 'user', targetId: user.id, metadata: { by: 'operator' } });
    return this.resetLink(token);
  }

  /** The token travels in the URL fragment, so it never reaches the logs of servers and proxies. */
  private resetLink(token: string): string {
    return `${this.options.appBaseUrl}/reset-password#token=${token}`;
  }

  async resetPassword(input: ResetPasswordRequest, meta: RequestMeta): Promise<void> {
    const passwordHash = await hashPassword(input.password);
    await this.prisma.$transaction(async (tx) => {
      const userId = await this.consumeToken(tx, input.token, 'PASSWORD_RESET');
      const now = this.clock();
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash, failedLoginCount: 0, lockedUntil: null },
      });
      // Every existing session (possibly an attacker's) is invalidated.
      await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
      await recordAudit(tx, {
        action: 'auth.password.reset',
        actorUserId: userId,
        targetType: 'user',
        targetId: userId,
        ipAddress: meta.ipAddress ?? null,
        requestId: meta.requestId,
      });
    });
  }

  private async sendVerificationEmail(userId: string, email: string): Promise<void> {
    const token = await this.issueToken(userId, 'EMAIL_VERIFICATION', EMAIL_VERIFICATION_TTL_MS);
    // Token travels in the URL fragment so it never reaches server/proxy access logs.
    const link = `${this.options.appBaseUrl}/verify-email#token=${token}`;
    await this.mailer.send({
      kind: 'EMAIL_VERIFICATION',
      to: email,
      subject: 'Verify your email address',
      text: `Confirm your email address within 24 hours: ${link}`,
      link,
    });
  }

  /** Issues a new single-use token and invalidates any outstanding token of the same type. */
  private async issueToken(userId: string, type: TokenType, ttlMs: number): Promise<string> {
    const now = this.clock();
    const token = generateToken();
    await this.prisma.$transaction([
      this.prisma.userToken.updateMany({
        where: { userId, type, consumedAt: null },
        data: { consumedAt: now },
      }),
      this.prisma.userToken.create({
        data: { userId, type, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + ttlMs) },
      }),
    ]);
    return token;
  }

  /**
   * Consumes a token exactly once. The conditional update (consumed_at IS NULL) makes
   * concurrent redemption attempts race-safe: only one can flip the row.
   */
  private async consumeToken(tx: Prisma.TransactionClient, token: string, type: TokenType): Promise<string> {
    const now = this.clock();
    const record = await tx.userToken.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { id: true, userId: true, type: true, expiresAt: true, consumedAt: true },
    });
    if (!record || record.type !== type || record.consumedAt || record.expiresAt.getTime() <= now.getTime()) {
      throw Errors.invalidToken();
    }
    const { count } = await tx.userToken.updateMany({
      where: { id: record.id, consumedAt: null },
      data: { consumedAt: now },
    });
    if (count !== 1) throw Errors.invalidToken();
    return record.userId;
  }
}
