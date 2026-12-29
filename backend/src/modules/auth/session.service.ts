import type { AuthContext, AuthUser } from '../../types/request.js';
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

interface SessionRow extends AuthUser {
  sessionId: string;
  csrfTokenHash: string;
  expiresAt: Date;
  lastUsedAt: Date;
  revokedAt: Date | null;
  status: 'ACTIVE' | 'SUSPENDED';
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
    // One joined query: this runs before every signed-in request.
    const [session] = await this.prisma.$queryRaw<SessionRow[]>`
      SELECT s.id AS "sessionId", s.csrf_token_hash AS "csrfTokenHash", s.expires_at AS "expiresAt", s.last_used_at AS "lastUsedAt", s.revoked_at AS "revokedAt",
             u.id, u.email, u.display_name AS "displayName", u.email_verified_at AS "emailVerifiedAt", u.platform_role::text AS "platformRole",
             u.status::text, u.created_at AS "createdAt"
        FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ${hashToken(token)}`;
    if (!session || session.revokedAt) return null;
    if (session.expiresAt.getTime() <= now.getTime()) return null;
    if (session.lastUsedAt.getTime() + this.options.sessionIdleTimeoutMs <= now.getTime()) return null;
    if (session.status !== 'ACTIVE') return null;

    const { sessionId, csrfTokenHash, id, email, displayName, emailVerifiedAt, platformRole, createdAt } = session;
    if (now.getTime() - session.lastUsedAt.getTime() >= LAST_USED_WRITE_INTERVAL_MS) {
      await this.prisma.session.update({ where: { id: sessionId }, data: { lastUsedAt: now } });
    }
    return { user: { id, email, displayName, emailVerifiedAt, platformRole, createdAt }, sessionId, csrfTokenHash };
  }

  async revoke(sessionId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: this.clock() },
    });
  }
}
