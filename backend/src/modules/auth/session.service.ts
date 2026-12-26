import type { AuthContext } from '../../types/request.js';
import type { Prisma, PrismaClient } from '../../lib/prisma.js';
import type { Clock } from '../../lib/clock.js';
import { generateToken, hashToken } from '../../lib/crypto.js';

/** last_used_at is refreshed at most this often to avoid a DB write on every request. */
export const LAST_USED_WRITE_INTERVAL_MS = 5 * 60_000;

export interface SessionServiceOptions {
  sessionTtlMs: number;
  sessionIdleTimeoutMs: number;
}

export interface IssuedSession {
  sessionId: string;
  token: string;
  csrfToken: string;
  expiresAt: Date;
}

export class SessionService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly options: SessionServiceOptions,
    private readonly clock: Clock,
  ) {}

  async create(
    userId: string,
    meta: { ipAddress?: string | undefined; userAgent?: string | undefined },
    /** Pass a transaction client to create the session atomically with the caller's other writes. */
    db: Pick<PrismaClient, 'session'> | Prisma.TransactionClient = this.prisma,
  ): Promise<IssuedSession> {
    const now = this.clock();
    const token = generateToken();
    const csrfToken = generateToken();
    const expiresAt = new Date(now.getTime() + this.options.sessionTtlMs);
    const session = await db.session.create({
      data: {
        userId,
        tokenHash: hashToken(token),
        csrfTokenHash: hashToken(csrfToken),
        expiresAt,
        lastUsedAt: now,
        ipAddress: meta.ipAddress?.slice(0, 64) ?? null,
        userAgent: meta.userAgent?.slice(0, 512) ?? null,
      },
      select: { id: true },
    });
    return { sessionId: session.id, token, csrfToken, expiresAt };
  }

  /** Returns the auth context for a valid, active session or null. */
  async resolve(token: string): Promise<AuthContext | null> {
    const now = this.clock();
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      select: {
        id: true,
        csrfTokenHash: true,
        expiresAt: true,
        lastUsedAt: true,
        revokedAt: true,
        user: {
          select: {
            id: true,
            email: true,
            displayName: true,
            emailVerifiedAt: true,
            platformRole: true,
            status: true,
            createdAt: true,
          },
        },
      },
    });
    if (!session || session.revokedAt) return null;
    if (session.expiresAt.getTime() <= now.getTime()) return null;
    if (session.lastUsedAt.getTime() + this.options.sessionIdleTimeoutMs <= now.getTime()) return null;
    if (session.user.status !== 'ACTIVE') return null;

    if (now.getTime() - session.lastUsedAt.getTime() >= LAST_USED_WRITE_INTERVAL_MS) {
      await this.prisma.session.update({ where: { id: session.id }, data: { lastUsedAt: now } });
    }
    const { status: _status, ...user } = session.user;
    return { user, sessionId: session.id, csrfTokenHash: session.csrfTokenHash };
  }

  async revoke(sessionId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: this.clock() },
    });
  }
}
