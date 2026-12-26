import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { LAST_USED_WRITE_INTERVAL_MS } from '../../src/modules/auth/session.service.js';
import { createUser, loginAs } from '../helpers/factories.js';
import { controllableClock, createTestApp } from '../helpers/test-app.js';

const HOUR = 3_600_000;
const MINUTE = 60_000;

async function setup(env: Record<string, string> = {}) {
  const clock = controllableClock(new Date('2027-01-01T00:00:00Z'));
  const ctx = createTestApp({ clock, env });
  const user = await createUser(ctx.prisma);
  const session = await loginAs(ctx.app, user.email);
  const me = () => request(ctx.app).get('/api/v1/auth/me').set('Cookie', `sid=${session.sessionToken}`);
  return { ...ctx, clock, user, session, me };
}

describe('SEC-AUTH-07 session expiry', () => {
  it('rejects sessions at the absolute TTL boundary', async () => {
    const { clock, me } = await setup({ SESSION_TTL_HOURS: '2', SESSION_IDLE_TIMEOUT_MINUTES: '1440' });
    for (let i = 0; i < 7; i += 1) {
      clock.advance(17 * MINUTE); // keep it active (well within idle timeout)
      expect((await me()).status).toBe(200);
    }
    clock.advance(2 * HOUR - 7 * 17 * MINUTE - 1);
    expect((await me()).status).toBe(200); // 1 ms before expiry
    clock.advance(1);
    expect((await me()).status).toBe(401);
  });

  it('rejects sessions idle longer than the idle timeout', async () => {
    const { clock, me } = await setup({ SESSION_IDLE_TIMEOUT_MINUTES: '30' });
    clock.advance(30 * MINUTE - 1);
    expect((await me()).status).toBe(200);
    clock.advance(30 * MINUTE);
    expect((await me()).status).toBe(401);
  });

  it('rejects revoked sessions', async () => {
    const { prisma, session, me } = await setup();
    await prisma.session.updateMany({ data: { revokedAt: new Date() } });
    expect((await me()).status).toBe(401);
    expect(session.sessionToken).toHaveLength(43);
  });

  it('SEC-AUTH-10 existing sessions stop working when the user is suspended', async () => {
    const { prisma, user, me } = await setup();
    expect((await me()).status).toBe(200);
    await prisma.user.update({ where: { id: user.id }, data: { status: 'SUSPENDED' } });
    expect((await me()).status).toBe(401);
  });
});

describe('PERF-04 throttled last_used_at writes', () => {
  it('only updates last_used_at once the write interval has elapsed', async () => {
    const { prisma, clock, user, me } = await setup();
    const initial = (await prisma.session.findFirstOrThrow({ where: { userId: user.id } })).lastUsedAt;
    clock.advance(LAST_USED_WRITE_INTERVAL_MS - 1);
    await me();
    expect((await prisma.session.findFirstOrThrow({ where: { userId: user.id } })).lastUsedAt).toEqual(initial);
    clock.advance(1);
    await me();
    const updated = (await prisma.session.findFirstOrThrow({ where: { userId: user.id } })).lastUsedAt;
    expect(updated.getTime() - initial.getTime()).toBe(LAST_USED_WRITE_INTERVAL_MS);
  });
});
