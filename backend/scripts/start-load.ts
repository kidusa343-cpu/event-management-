/**
 * Prepares an ISOLATED load-test environment and starts the compiled API against it.
 *
 *   npm run build -w @event-platform/backend && npm run load:env -w @event-platform/backend
 *
 * - Resets DATABASE_URL_LOAD (name must end in `_load`, enforced by assertIsolatedDatabaseUrl).
 * - Applies the normal development seed (dev-only admin from SEED_ADMIN_* + demo venues).
 * - Creates LOAD_USER_COUNT verified load-test users `load-user-<n>@load.event-platform.local`
 *   whose password comes from LOAD_USER_PASSWORD (env only, never printed or hard-coded).
 * - Optionally clones the published demo venues until LOAD_VENUE_COUNT venues exist, for the
 *   "search with 100k spaces" scenario (PERF-04).
 * - Optionally adds LOAD_VENDOR_COUNT vendor businesses (business n is owned by load-user-<n>), each with
 *   LOAD_VENDOR_LISTINGS listings and LOAD_VENDOR_BOOKINGS bookings (load-vendors.ts), for vendor.k6.js.
 * - Starts `node dist/server.js` with rate limits raised for THIS PROCESS ONLY: k6 drives
 *   thousands of requests from one IP, which the production limiter would (correctly) reject.
 *   The shipped defaults in .env.example are unchanged.
 *
 * Refuses to run with NODE_ENV=production.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';
import { hashPassword } from '../src/lib/password.js';
import { createPrismaClient } from '../src/lib/prisma.js';
import { runSeed } from '../src/seed/run-seed.js';
import { readSeedConfig } from '../src/seed/seed-config.js';
import { resetIsolatedDatabase } from './isolated-db.js';
import { addLoadVendors } from './load-vendors.js';

const rootEnv = resolve(import.meta.dirname, '..', '..', '.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

if (process.env.NODE_ENV === 'production') throw new Error('Refusing to prepare a load environment with NODE_ENV=production');

const url = process.env.DATABASE_URL_LOAD;
if (!url) throw new Error('DATABASE_URL_LOAD is not set (see .env.example)');
const loadPassword = process.env.LOAD_USER_PASSWORD ?? '';
if (loadPassword.length < 12 || loadPassword.length > 128) {
  throw new Error('LOAD_USER_PASSWORD must be set in .env (12–128 characters)');
}
const userCount = Number(process.env.LOAD_USER_COUNT ?? '60');
const venueTarget = Number(process.env.LOAD_VENUE_COUNT ?? '0');
if (!Number.isInteger(userCount) || userCount < 1 || userCount > 1000) throw new Error('LOAD_USER_COUNT must be 1–1000');
if (!Number.isInteger(venueTarget) || venueTarget < 0 || venueTarget > 200_000) throw new Error('LOAD_VENUE_COUNT must be 0–200000');
const vendorLoad = {
  businesses: Number(process.env.LOAD_VENDOR_COUNT ?? '0'),
  listings: Number(process.env.LOAD_VENDOR_LISTINGS ?? '4'),
  bookings: Number(process.env.LOAD_VENDOR_BOOKINGS ?? '300'),
};
if (!Object.values(vendorLoad).every(Number.isInteger) || vendorLoad.businesses < 0 || vendorLoad.businesses > userCount) {
  throw new Error('LOAD_VENDOR_COUNT must be between 0 and LOAD_USER_COUNT (each business needs an owner)');
}
if (vendorLoad.listings < 1 || vendorLoad.listings > 60 || vendorLoad.bookings < 1 || vendorLoad.bookings > 5000) {
  throw new Error('LOAD_VENDOR_LISTINGS must be 1–60 and LOAD_VENDOR_BOOKINGS 1–5000');
}

console.log('[load] resetting isolated load database…');
await resetIsolatedDatabase(url);

const prisma = createPrismaClient({ databaseUrl: url, dbPoolMax: 2, dbStatementTimeoutMs: 600_000 });
try {
  await runSeed(prisma, readSeedConfig({ ...process.env, NODE_ENV: 'test' }));
  const passwordHash = await hashPassword(loadPassword);
  const now = new Date();
  await prisma.user.createMany({
    data: Array.from({ length: userCount }, (_, i) => ({
      email: `load-user-${i + 1}@load.event-platform.local`,
      displayName: `Load user ${i + 1} (load-test only)`,
      passwordHash,
      emailVerifiedAt: now,
    })),
  });
  console.log(`[load] created ${userCount} verified load-test users`);
} finally {
  await prisma.$disconnect();
}

if (venueTarget > 0) {
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    const { rows } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM venues');
    const existing = rows[0]!.n;
    const copies = Math.max(0, Math.ceil((venueTarget - existing) / existing));
    if (copies > 0) {
      console.log(`[load] cloning ${existing} demo venues ×${copies} (target ${venueTarget})…`);
      // One statement per child table, all keyed by a mapping table; synthetic venues are marked is_demo
      // and get unique slugs, so they never collide with the curated demo data.
      await db.query('BEGIN');
      await db.query(
        `CREATE TEMP TABLE venue_clone_map ON COMMIT DROP AS
           SELECT v.id AS source_id, gen_random_uuid() AS new_id, g.n
             FROM venues v CROSS JOIN generate_series(1, $1::int) AS g(n)`,
        [copies],
      );
      await db.query(`
        INSERT INTO venues (id, organization_id, slug, name, tagline, description, category, setting, status, is_demo,
          featured, address, city, region, country, timezone, currency, hourly_rate_minor, tax_basis_points,
          deposit_basis_points, max_capacity, event_types, facilities, accessibility, parking_available, parking_spaces,
          parking_details, booking_conditions, cancellation_policy, slot_step_minutes, min_duration_minutes,
          max_duration_minutes, lead_time_minutes, horizon_days, buffer_before_minutes, buffer_after_minutes,
          open_days, created_at, updated_at)
        SELECT m.new_id, v.organization_id, left(v.slug, 140) || '-load-' || m.n, v.name || ' ' || m.n, v.tagline,
          v.description, v.category, v.setting, v.status, true, false, v.address, v.city, v.region, v.country,
          v.timezone, v.currency, v.hourly_rate_minor + (m.n % 50) * 100, v.tax_basis_points, v.deposit_basis_points,
          v.max_capacity, v.event_types, v.facilities, v.accessibility, v.parking_available, v.parking_spaces,
          v.parking_details, v.booking_conditions, v.cancellation_policy, v.slot_step_minutes, v.min_duration_minutes,
          v.max_duration_minutes, v.lead_time_minutes, v.horizon_days, v.buffer_before_minutes, v.buffer_after_minutes,
          v.open_days, now(), now()
        FROM venue_clone_map m JOIN venues v ON v.id = m.source_id`);
      for (const table of ['venue_images', 'venue_spaces', 'venue_pricing_rules', 'venue_fees', 'venue_opening_hours']) {
        const cols = await db.query<{ column_name: string }>(
          `SELECT column_name FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = $1 AND column_name NOT IN ('id', 'venue_id')
            ORDER BY ordinal_position`,
          [table],
        );
        const list = cols.rows.map((c) => `"${c.column_name}"`).join(', ');
        const select = cols.rows.map((c) => `t."${c.column_name}"`).join(', ');
        // Table and column names come from the fixed list above / information_schema, never user input.
        await db.query(
          `INSERT INTO ${table} (id, venue_id, ${list})
             SELECT gen_random_uuid(), m.new_id, ${select} FROM venue_clone_map m JOIN ${table} t ON t.venue_id = m.source_id`,
        );
      }
      await db.query('COMMIT');
      await db.query('ANALYZE');
    }
    const after = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM venues');
    console.log(`[load] venues in load database: ${after.rows[0]!.n}`);
  } catch (err) {
    await db.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    await db.end();
  }
}

if (vendorLoad.businesses > 0) {
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    console.log(`[load] adding ${vendorLoad.businesses} vendor businesses with ${vendorLoad.listings} listings and up to ${vendorLoad.bookings} bookings each…`);
    await addLoadVendors(db, vendorLoad);
  } finally {
    await db.end();
  }
}

const port = process.env.LOAD_API_PORT ?? '4300';
console.log(`[load] starting compiled API on 127.0.0.1:${port} (rate limits raised for this process only)`);
const child = spawn(process.execPath, ['dist/server.js'], {
  cwd: resolve(import.meta.dirname, '..'),
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'development',
    DATABASE_URL: url,
    API_PORT: port,
    LOG_LEVEL: 'warn',
    RATE_LIMIT_MAX: '100000',
    AUTH_RATE_LIMIT_MAX: '10000',
  },
});
const forward = (signal: NodeJS.Signals) => child.kill(signal);
process.on('SIGTERM', forward);
process.on('SIGINT', forward);
child.on('exit', (code) => process.exit(code ?? 0));
