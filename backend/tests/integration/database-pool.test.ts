import { connect, createServer, type AddressInfo, type Socket } from 'node:net';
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

/**
 * A hosted database that nobody used for a while sleeps, and takes seconds to answer the first visitor. That visitor
 * must get the page, not an error (2026-12-31: opening a checklist failed whenever waking took more than 5 seconds).
 */
describe('PERF-POOL-02 a database that has to wake up', () => {
  const WAKES_AFTER_MS = 6_000;
  const real = new URL(testDatabaseUrl());
  const sockets = new Set<Socket>();
  const sleeping = createServer((visitor) => {
    const database = connect(Number(real.port || 5432), real.hostname);
    for (const s of [visitor, database]) {
      sockets.add(s);
      s.on('error', () => undefined);
      s.on('close', () => { visitor.destroy(); database.destroy(); });
    }
    setTimeout(() => { visitor.pipe(database); database.pipe(visitor); }, WAKES_AFTER_MS);
  });
  afterAll(async () => {
    for (const s of sockets) s.destroy();
    await new Promise((done) => sleeping.close(done));
  });

  it('is waited for, by reading and by writing', async () => {
    await new Promise<void>((done) => sleeping.listen(0, '127.0.0.1', done));
    const url = new URL(real);
    url.host = `127.0.0.1:${(sleeping.address() as AddressInfo).port}`;
    const prisma = createPrismaClient({ databaseUrl: url.toString(), dbPoolMax: 2, dbStatementTimeoutMs: 5_000 });
    try {
      const results = await Promise.allSettled([prisma.$queryRaw`SELECT 1 AS n`, prisma.$transaction((tx) => tx.$queryRaw`SELECT 1 AS n`)]);
      expect(results).toEqual([{ status: 'fulfilled', value: [{ n: 1 }] }, { status: 'fulfilled', value: [{ n: 1 }] }]);
    } finally {
      await prisma.$disconnect();
    }
  });
});
