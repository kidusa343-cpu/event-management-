import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import pg from 'pg';

const ISOLATED_DB_NAME = /^[a-z0-9_]+_(test|e2e|load)$/;

/**
 * Guard: destructive test/e2e/load setup may only target databases whose name ends in
 * `_test`, `_e2e` or `_load`. Protects development and production data from accidental wipes.
 */
export function assertIsolatedDatabaseUrl(url: string): { dbName: string; adminUrl: string } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Isolated database URL is not a valid URL');
  }
  if (!/^postgres(ql)?:$/.test(parsed.protocol)) throw new Error('Isolated database URL must be postgresql://');
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!ISOLATED_DB_NAME.test(dbName)) {
    throw new Error(`Refusing to use database "${dbName}": name must match ${ISOLATED_DB_NAME}`);
  }
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { dbName, adminUrl: admin.toString() };
}

/** Creates the database if missing, drops all objects, and applies migrations. */
export async function resetIsolatedDatabase(url: string): Promise<void> {
  const { dbName, adminUrl } = assertIsolatedDatabaseUrl(url);

  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (exists.rowCount === 0) await admin.query(`CREATE DATABASE "${dbName}"`); // name validated above
  } finally {
    await admin.end();
  }

  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    await db.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  } finally {
    await db.end();
  }

  const backendDir = resolve(import.meta.dirname, '..');
  execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['prisma', 'migrate', 'deploy'], {
    cwd: backendDir,
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}
