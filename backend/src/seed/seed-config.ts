import { emailSchema, passwordSchema } from '@event-platform/shared';

export interface SeedConfig {
  adminEmail: string;
  adminPassword: string;
}

export class SeedConfigError extends Error {
  override name = 'SeedConfigError';
}

/**
 * Reads the development test-account credentials from the environment (root `.env`).
 * Credentials are never hard-coded; the seed refuses to run in production.
 */
export function readSeedConfig(env: NodeJS.ProcessEnv): SeedConfig {
  if (env['NODE_ENV'] === 'production') {
    throw new SeedConfigError('Refusing to seed: NODE_ENV=production. The test account is development-only.');
  }
  const email = emailSchema.safeParse(env['SEED_ADMIN_EMAIL'] ?? '');
  if (!email.success) throw new SeedConfigError('SEED_ADMIN_EMAIL must be set to a valid email address in .env');
  const password = env['SEED_ADMIN_PASSWORD'] ?? '';
  if (!passwordSchema.safeParse(password).success) {
    throw new SeedConfigError('SEED_ADMIN_PASSWORD must be set in .env and satisfy the password policy (12–128 characters)');
  }
  if (/change[-_ ]?me|password|example/i.test(password)) {
    throw new SeedConfigError('SEED_ADMIN_PASSWORD still looks like a placeholder; choose a unique value in .env');
  }
  return { adminEmail: email.data, adminPassword: password };
}
