import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { defineConfig, devices } from '@playwright/test';

// SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD and the test database come from the root .env (or CI env) — never from source.
// Only these are imported: loading the whole file would leak NODE_ENV into `next build`.
const rootEnv = resolve(import.meta.dirname, '..', '.env');
if (existsSync(rootEnv)) {
  const parsed = parseEnv(readFileSync(rootEnv, 'utf8'));
  for (const key of ['SEED_ADMIN_EMAIL', 'SEED_ADMIN_PASSWORD', 'DATABASE_URL_E2E'] as const) if (parsed[key]) process.env[key] ??= parsed[key];
}
// The vendor test account lives only in the e2e database, which every run rebuilds: its password is made up per run.
// Workers inherit these from the main process, so they sign in with the same values the seed used.
process.env['SEED_VENDOR_EMAIL'] ||= 'e2e-vendor@event-platform.local';
process.env['SEED_VENDOR_PASSWORD'] ||= `e2e-${randomUUID()}`;
// What the web server proves itself to the API with (security.md §4), so that every visitor has their own limit.
process.env['WEB_API_KEY'] = `e2e-${randomUUID()}`;
// The platform sends no email. Should the API ever write one, it is copied here, and a test notices.
if (!process.env['E2E_MAIL_FILE']) {
  const dir = mkdtempSync(join(tmpdir(), 'event-platform-e2e-'));
  process.env['E2E_MAIL_FILE'] = join(dir, 'mail.jsonl');
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
}

/**
 * E2E runs a real browser against a production build of the frontend and the API
 * connected to the isolated `*_e2e` database (reset on every run).
 */
const API_PORT = 4100;
const WEB_PORT = 3100;
const WEB_ORIGIN = `http://127.0.0.1:${WEB_PORT}`;

/** `E2E_BROWSERS=firefox,webkit` runs the same tests in Firefox and in Safari's engine (after `npx playwright install`). */
const ENGINES = { chromium: devices['Desktop Chrome'], firefox: devices['Desktop Firefox'], webkit: devices['Desktop Safari'] };
const projects = (process.env['E2E_BROWSERS'] || 'chromium').split(',').map((name) => {
  const use = ENGINES[name as keyof typeof ENGINES];
  if (!use) throw new Error(`E2E_BROWSERS: "${name}" is not one of ${Object.keys(ENGINES).join(', ')}`);
  // Safari's engine draws everything on the processor here, the 3D carousel included, and so takes longer.
  return { name, use, ...(name === 'webkit' ? { timeout: 120_000 } : {}) };
});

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
  projects,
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
      // The tests stand in for the one proxy in front of the web server: they say which visitor each request is from.
      env: { E2E_BUILD: '1', API_INTERNAL_URL: `http://127.0.0.1:${API_PORT}`, WEB_TRUSTED_PROXIES: '1', EMAIL_DELIVERY: 'off' },
    },
  ],
});
