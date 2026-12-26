import { describe, expect, it } from 'vitest';
import { readSeedConfig, SeedConfigError } from '../../src/seed/seed-config.js';

const good = { SEED_ADMIN_EMAIL: ' Admin@Dev.Local ', SEED_ADMIN_PASSWORD: 'a-Unique-dev-secret-42' };

describe('SEED-CFG dev test-account configuration', () => {
  it('reads credentials from the environment and normalizes the email', () => {
    expect(readSeedConfig({ ...good, NODE_ENV: 'development' })).toEqual({ adminEmail: 'admin@dev.local', adminPassword: 'a-Unique-dev-secret-42' });
  });

  it('refuses to run in production', () => {
    expect(() => readSeedConfig({ ...good, NODE_ENV: 'production' })).toThrow(/production/);
  });

  it.each([
    [{ SEED_ADMIN_PASSWORD: good.SEED_ADMIN_PASSWORD }, /SEED_ADMIN_EMAIL/],
    [{ SEED_ADMIN_EMAIL: 'not-an-email', SEED_ADMIN_PASSWORD: good.SEED_ADMIN_PASSWORD }, /SEED_ADMIN_EMAIL/],
    [{ SEED_ADMIN_EMAIL: good.SEED_ADMIN_EMAIL }, /SEED_ADMIN_PASSWORD/],
    [{ SEED_ADMIN_EMAIL: good.SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD: 'short' }, /policy/],
    [{ SEED_ADMIN_EMAIL: good.SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD: 'change-me-please-now' }, /placeholder/],
  ])('rejects missing, invalid or placeholder values (%#)', (env, message) => {
    expect(() => readSeedConfig(env)).toThrow(SeedConfigError);
    expect(() => readSeedConfig(env)).toThrow(message);
  });
});
