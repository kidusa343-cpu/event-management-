import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { resetIsolatedDatabase } from '../../scripts/isolated-db.js';

/** Runs once before the integration project: fresh, migrated, isolated database. */
export default async function setup(): Promise<void> {
  const rootEnv = resolve(import.meta.dirname, '..', '..', '..', '.env');
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('DATABASE_URL_TEST is not set (see .env.example)');
  await resetIsolatedDatabase(url);
}
