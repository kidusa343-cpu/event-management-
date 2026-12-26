/**
 * Starts the API for Playwright against the isolated *_e2e database (reset on every run).
 * Used by frontend/playwright.config.ts → `npm run start:e2e -w @event-platform/backend`.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createPrismaClient } from '../src/lib/prisma.js';
import { runSeed } from '../src/seed/run-seed.js';
import { readSeedConfig } from '../src/seed/seed-config.js';
import { resetIsolatedDatabase } from './isolated-db.js';

const rootEnv = resolve(import.meta.dirname, '..', '..', '.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const url = process.env.DATABASE_URL_E2E;
if (!url) throw new Error('DATABASE_URL_E2E is not set (see .env.example)');
await resetIsolatedDatabase(url);

// Same seed as development (dev-only admin from SEED_ADMIN_* + demo venues), applied to the isolated e2e DB.
const seedPrisma = createPrismaClient({ databaseUrl: url, dbPoolMax: 2, dbStatementTimeoutMs: 30_000 });
try {
  await runSeed(seedPrisma, readSeedConfig({ ...process.env, NODE_ENV: 'test' }));
} finally {
  await seedPrisma.$disconnect();
}

const port = process.env.E2E_API_PORT ?? '4100';
const origin = process.env.E2E_WEB_ORIGIN ?? 'http://127.0.0.1:3100';
const child = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
  cwd: resolve(import.meta.dirname, '..'),
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'development',
    DATABASE_URL: url,
    API_PORT: port,
    CORS_ORIGINS: origin,
    APP_BASE_URL: origin,
    LOG_LEVEL: 'warn',
  },
});
const forward = (signal: NodeJS.Signals) => child.kill(signal);
process.on('SIGTERM', forward);
process.on('SIGINT', forward);
child.on('exit', (code) => process.exit(code ?? 0));
