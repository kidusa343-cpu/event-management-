import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { defineConfig, devices } from '@playwright/test';

// SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD come from the root .env (or CI env) — never from source.
// Only these two are imported: loading the whole file would leak NODE_ENV into `next build`.
const rootEnv = resolve(import.meta.dirname, '..', '.env');
if (existsSync(rootEnv)) {
  const parsed = parseEnv(readFileSync(rootEnv, 'utf8'));
  for (const key of ['SEED_ADMIN_EMAIL', 'SEED_ADMIN_PASSWORD'] as const) process.env[key] ??= parsed[key];
}

/**
 * E2E runs a real browser against a production build of the frontend and the API
 * connected to the isolated `*_e2e` database (reset on every run).
 */
const API_PORT = 4100;
const WEB_PORT = 3100;
const WEB_ORIGIN = `http://127.0.0.1:${WEB_PORT}`;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: { baseURL: WEB_ORIGIN, trace: 'retain-on-failure' },
  timeout: 60_000,
  expect: { timeout: 15_000 },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm run start:e2e -w @event-platform/backend',
      cwd: '..',
      url: `http://127.0.0.1:${API_PORT}/health/ready`,
      // Resets the e2e database and seeds the demo venues and vendors before starting: ~2 min on a slow machine.
      timeout: 240_000,
      reuseExistingServer: false,
      // The API logs at `warn` in e2e: piping stdout surfaces server errors (5xx causes) in the test output.
      stdout: 'pipe',
      env: { E2E_API_PORT: String(API_PORT), E2E_WEB_ORIGIN: WEB_ORIGIN },
    },
    {
      command: `npx next build && npx next start --port ${WEB_PORT} --hostname 127.0.0.1`,
      url: WEB_ORIGIN,
      timeout: 300_000,
      reuseExistingServer: false,
      env: { API_INTERNAL_URL: `http://127.0.0.1:${API_PORT}` },
    },
  ],
});
