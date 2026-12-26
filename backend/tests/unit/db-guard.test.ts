import { describe, expect, it } from 'vitest';
import { assertIsolatedDatabaseUrl } from '../../scripts/isolated-db.js';

describe('FND-DB-01 isolated database guard', () => {
  it.each([
    'postgresql://u:p@localhost:5432/event_platform_test',
    'postgres://u:p@localhost/event_platform_e2e',
    'postgresql://u:p@localhost:5432/event_platform_load',
  ])('accepts %s', (url) => {
    const { adminUrl } = assertIsolatedDatabaseUrl(url);
    expect(new URL(adminUrl).pathname).toBe('/postgres');
  });

  it.each([
    'postgresql://u:p@localhost:5432/event_platform_dev',
    'postgresql://u:p@localhost:5432/production',
    'postgresql://u:p@localhost:5432/test',
    'postgresql://u:p@localhost:5432/my-db_test',
    'postgresql://u:p@localhost:5432/x_test;drop',
    'postgresql://u:p@localhost:5432/event_platform_loadtest',
  ])('refuses non-isolated database %s', (url) => {
    expect(() => assertIsolatedDatabaseUrl(url)).toThrow(/Refusing/);
  });

  it('rejects invalid URLs and non-postgres schemes', () => {
    expect(() => assertIsolatedDatabaseUrl('not a url')).toThrow(/valid URL/);
    expect(() => assertIsolatedDatabaseUrl('mysql://u@h/x_test')).toThrow(/postgresql/);
  });
});
