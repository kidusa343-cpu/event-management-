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

  it('the vendor test account is optional, but never half-configured or shared with the administrator', () => {
    const vendor = { SEED_VENDOR_EMAIL: 'Vendor@Dev.Local', SEED_VENDOR_PASSWORD: 'another-Unique-secret-7' };
    expect(readSeedConfig(good).vendor).toBeUndefined();
    expect(readSeedConfig({ ...good, ...vendor }).vendor).toEqual({ email: 'vendor@dev.local', password: 'another-Unique-secret-7' });
    expect(() => readSeedConfig({ ...good, SEED_VENDOR_EMAIL: vendor.SEED_VENDOR_EMAIL })).toThrow(/SEED_VENDOR_PASSWORD/);
    expect(() => readSeedConfig({ ...good, SEED_VENDOR_PASSWORD: vendor.SEED_VENDOR_PASSWORD })).toThrow(/SEED_VENDOR_EMAIL/);
    expect(() => readSeedConfig({ ...good, ...vendor, SEED_VENDOR_PASSWORD: 'change-me-please-now' })).toThrow(/placeholder/);
    expect(() => readSeedConfig({ ...good, ...vendor, SEED_VENDOR_EMAIL: 'admin@dev.local' })).toThrow(/differ/);
  });
});
