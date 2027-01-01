import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from '../../src/app.js';
import { loadConfig, type AppConfig } from '../../src/config/env.js';
import { systemClock, type Clock } from '../../src/lib/clock.js';
import { createLogger } from '../../src/lib/logger.js';
import { createPrismaClient, type PrismaClient } from '../../src/lib/prisma.js';
import type { FlightProvider } from '../../src/modules/flights/provider.js';
import { AuthService } from '../../src/modules/auth/auth.service.js';
import { MemoryMailer } from '../../src/modules/auth/mailer.js';
import { SessionService } from '../../src/modules/auth/session.service.js';
import { assertIsolatedDatabaseUrl } from '../../scripts/isolated-db.js';

const rootEnv = resolve(import.meta.dirname, '..', '..', '..', '.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export const TEST_ORIGIN = 'http://localhost:3000';

export function testDatabaseUrl(): string {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('DATABASE_URL_TEST is not set');
  assertIsolatedDatabaseUrl(url);
  return url;
}

let shared: PrismaClient | undefined;

export function getTestPrisma(): PrismaClient {
  shared ??= createPrismaClient({ databaseUrl: testDatabaseUrl(), dbPoolMax: 10, dbStatementTimeoutMs: 10_000 });
  return shared;
}

export async function disconnectTestPrisma(): Promise<void> {
  await shared?.$disconnect();
  shared = undefined;
}

export function testConfig(overrides: Record<string, string> = {}): AppConfig {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: testDatabaseUrl(),
    CORS_ORIGINS: TEST_ORIGIN,
    APP_BASE_URL: TEST_ORIGIN,
    RATE_LIMIT_MAX: '100000',
    AUTH_RATE_LIMIT_MAX: '10000',
    UPLOAD_RATE_LIMIT_MAX: '10000',
    LOG_LEVEL: 'silent',
    // Most tests of accounts follow the links in mails; what holds without email is in email-off.test.ts.
    EMAIL_DELIVERY: overrides['NODE_ENV'] === 'production' ? 'off' : 'log',
    ...overrides,
  });
}

/**
 * Mutable clock for expiry/lockout tests. Starts now unless the test needs a date: the database stamps rows with
 * its own time and refuses a session or link that ends before it was made, so a start that has passed breaks sign-in.
 */
export function controllableClock(start = new Date()): Clock & { advance: (ms: number) => void; set: (d: Date) => void } {
  let now = start.getTime();
  const clock = (() => new Date(now)) as Clock & { advance: (ms: number) => void; set: (d: Date) => void };
  clock.advance = (ms) => {
    now += ms;
  };
  clock.set = (d) => {
    now = d.getTime();
  };
  return clock;
}

export function createTestApp(options: { env?: Record<string, string>; clock?: Clock; prisma?: PrismaClient; flights?: FlightProvider } = {}) {
  const config = testConfig(options.env);
  const prisma = options.prisma ?? getTestPrisma();
  const mailer = new MemoryMailer();
  const logger = createLogger({ level: process.env['TEST_LOG_LEVEL'] ?? 'silent' });
  const app = createApp({ config, prisma, logger, mailer, ...(options.clock ? { clock: options.clock } : {}), ...(options.flights ? { flights: options.flights } : {}) });
  /** What the operator's command uses (scripts/reset-link.ts). */
  const auth = new AuthService(prisma, new SessionService(prisma, config, options.clock ?? systemClock), mailer, logger, config, options.clock ?? systemClock);
  return { app, prisma, mailer, config, auth };
}
