import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type * as pg from 'pg';

// The driver belongs to the API; the browser tests borrow it.
const { Client } = createRequire(resolve(import.meta.dirname, '../../../backend/package.json'))('pg') as typeof pg;

/**
 * Makes the test database keep everybody waiting who wants something from `table`, as a hosted one does while it wakes
 * up. Returns what lets them through again. The API gives up on a query after 10 seconds, so keep it short.
 */
export async function keepWaiting(table: 'workspace_tasks' | 'workspaces'): Promise<() => Promise<void>> {
  const url = process.env['DATABASE_URL_E2E'] ?? '';
  if (!URL.canParse(url) || !new URL(url).pathname.endsWith('_e2e')) throw new Error('DATABASE_URL_E2E does not name an *_e2e database');
  const client = new Client({ connectionString: url });
  await client.connect();
  await client.query('BEGIN');
  await client.query(`LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE`);
  return () => client.end(); // ends the transaction, and with it the lock
}
