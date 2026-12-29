import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { createPrismaClient } from '../../src/lib/prisma.js';
import { testDatabaseUrl } from '../helpers/test-app.js';

/**
 * One page asks for several things at once, over several connections. Opening one takes a moment, and seconds
 * on a busy machine (a page failed that way on 2026-12-28), so those already open are kept for the next visitor.
 */
describe('PERF-POOL database connections', () => {
  const url = new URL(testDatabaseUrl());
  url.searchParams.set('application_name', 'pool-test');
  const prisma = createPrismaClient({ databaseUrl: url.toString(), dbPoolMax: 5, dbStatementTimeoutMs: 5_000 });
  const open = async () => Number((await prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM pg_stat_activity WHERE application_name = 'pool-test'`)[0]!.n);
  afterEach(() => { vi.useRealTimers(); });
  afterAll(() => prisma.$disconnect());

  it('stay open through a quiet spell', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await Promise.all(Array.from({ length: 5 }, () => prisma.$queryRaw`SELECT 1 FROM pg_sleep(0.2)`));
    expect(await open()).toBe(5);
    vi.advanceTimersByTime(10 * 60_000);
    vi.useRealTimers();
    await new Promise((done) => setTimeout(done, 200)); // closing would take a moment
    expect(await open()).toBe(5);
  });
});
