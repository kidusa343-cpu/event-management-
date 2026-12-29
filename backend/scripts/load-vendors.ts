/**
 * Vendor businesses for load tests: LOAD_VENDOR_COUNT businesses, each owned by one load user, with
 * listings copied from the demo vendors, one venue, and a history of bookings and open requests.
 * Isolated `*_load` database only (start-load.ts checks that before calling this).
 */
import type pg from 'pg';

export interface VendorLoad {
  /** Businesses; business n belongs to load-user-<n>. */
  businesses: number;
  listings: number;
  /** Bookings per business, from 300 days ago to 180 days ahead. */
  bookings: number;
}

/** Copies every row of `table` that belongs to a source parent to that parent's copy. */
async function copyChildren(db: pg.Client, table: string, parent: string, map: string): Promise<void> {
  const cols = await db.query<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1 AND column_name NOT IN ('id', $2) ORDER BY ordinal_position`,
    [table, parent],
  );
  // Names come from the fixed calls below and information_schema, never from input.
  const list = cols.rows.map((c) => `"${c.column_name}"`).join(', ');
  const values = cols.rows.map((c) => `t."${c.column_name}"`).join(', ');
  await db.query(`INSERT INTO ${table} (id, ${parent}, ${list}) SELECT gen_random_uuid(), m.new_id, ${values} FROM ${map} m JOIN ${table} t ON t.${parent} = m.source_id`);
}

/** Every column of a parent row, with some replaced. */
async function copyParents(db: pg.Client, table: string, map: string, replace: Record<string, string>): Promise<void> {
  const cols = await db.query<{ column_name: string }>(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`, [table]);
  const names = cols.rows.map((c) => c.column_name);
  const values = names.map((n) => replace[n] ?? `t."${n}"`).join(', ');
  await db.query(`INSERT INTO ${table} (${names.map((n) => `"${n}"`).join(', ')}) SELECT ${values} FROM ${map} m JOIN ${table} t ON t.id = m.source_id`);
}

export async function addLoadVendors(db: pg.Client, { businesses, listings, bookings }: VendorLoad): Promise<void> {
  await db.query('BEGIN');
  try {
    await db.query(
      `CREATE TEMP TABLE load_orgs ON COMMIT DROP AS
         SELECT g.n, gen_random_uuid() AS id, u.id AS owner_id FROM generate_series(1, $1::int) AS g(n)
           JOIN users u ON u.email = 'load-user-' || g.n || '@load.event-platform.local'`,
      [businesses],
    );
    await db.query(`INSERT INTO organizations (id, name, slug, kind, about, city, contact_email, created_at, updated_at)
      SELECT id, 'Load business ' || n, 'load-business-' || n, 'VENDOR', 'Synthetic load-test business.', 'Addis Ababa', 'load@example.com', now(), now() FROM load_orgs`);
    await db.query(`INSERT INTO memberships (id, organization_id, user_id, role, created_at) SELECT gen_random_uuid(), id, owner_id, 'OWNER', now() FROM load_orgs`);

    await db.query(
      `CREATE TEMP TABLE load_vendors ON COMMIT DROP AS
         WITH sources AS (SELECT id, row_number() OVER (ORDER BY slug) - 1 AS i, count(*) OVER () AS total FROM vendors WHERE status = 'PUBLISHED')
         SELECT s.id AS source_id, gen_random_uuid() AS new_id, o.id AS org_id, o.n * 1000 + g.k AS n
           FROM load_orgs o CROSS JOIN generate_series(1, $1::int) AS g(k) JOIN sources s ON s.i = (o.n * $1::int + g.k) % s.total`,
      [listings],
    );
    await copyParents(db, 'vendors', 'load_vendors', { id: 'm.new_id', organization_id: 'm.org_id', slug: `left(t.slug, 140) || '-load-' || m.n`, name: `t.name || ' ' || m.n`, featured: 'false' });
    for (const table of ['vendor_images', 'vendor_reviews']) await copyChildren(db, table, 'vendor_id', 'load_vendors');
    await db.query(`CREATE TEMP TABLE load_services ON COMMIT DROP AS
      SELECT s.id AS source_id, gen_random_uuid() AS new_id, m.new_id AS vendor_id, m.org_id FROM load_vendors m JOIN vendor_services s ON s.vendor_id = m.source_id`);
    await copyParents(db, 'vendor_services', 'load_services', { id: 'm.new_id', vendor_id: 'm.vendor_id' });
    for (const table of ['vendor_service_images', 'vendor_packages', 'vendor_extras']) await copyChildren(db, table, 'service_id', 'load_services');

    // Bookings: options in turn, dates spread evenly, every tenth one cancelled. A cancelled booking holds no slot.
    await db.query(
      `CREATE TEMP TABLE load_bookings ON COMMIT DROP AS
         WITH options AS (SELECT s.*, row_number() OVER (PARTITION BY org_id ORDER BY new_id) - 1 AS i, count(*) OVER (PARTITION BY org_id) AS total FROM load_services s),
              people AS (SELECT id, row_number() OVER (ORDER BY id) - 1 AS i, count(*) OVER () AS total FROM users WHERE email LIKE 'load-user-%')
         SELECT gen_random_uuid() AS id, o.new_id AS service_id, o.vendor_id, p.id AS customer_id, b.g, b.g % 10 = 0 AS cancelled,
                (now() AT TIME ZONE 'UTC')::date - 300 + (b.g * 480 / $1::int) AS day
           FROM load_orgs lo CROSS JOIN generate_series(1, $1::int) AS b(g)
           JOIN options o ON o.org_id = lo.id AND o.i = b.g % o.total
           JOIN people p ON p.i = (lo.n * 7 + b.g) % p.total`,
      [bookings],
    );
    await db.query(`DELETE FROM load_bookings a USING load_bookings b WHERE a.service_id = b.service_id AND a.day = b.day AND a.id > b.id`);
    await db.query(`INSERT INTO vendor_bookings (id, service_id, vendor_id, customer_id, status, period, start_date, end_date, package_name, configuration, currency, total_minor,
          price_lines, idempotency_key, request_hash, confirmed_at, cancelled_at, cancelled_by_supplier)
      SELECT b.id, b.service_id, b.vendor_id, b.customer_id, (CASE WHEN b.cancelled THEN 'CANCELLED' ELSE 'CONFIRMED' END)::"BookingStatus", NULL, b.day, b.day, p.name,
          jsonb_build_object('packageId', p.id, 'packageName', p.name, 'quantities', '{}'::jsonb, 'extras', '[]'::jsonb), v.currency, p.price_minor,
          jsonb_build_array(jsonb_build_object('label', p.name, 'detail', NULL, 'amountMinor', p.price_minor)), 'load-' || b.id, repeat('0', 64),
          least(now(), b.day::timestamptz - interval '20 days'), CASE WHEN b.cancelled THEN least(now(), b.day::timestamptz - interval '10 days') END, false
        FROM load_bookings b JOIN vendors v ON v.id = b.vendor_id
        JOIN LATERAL (SELECT id, name, price_minor FROM vendor_packages WHERE service_id = b.service_id ORDER BY position LIMIT 1) p ON true`);
    // The whole day, whatever the category books by.
    await db.query(`INSERT INTO vendor_booking_slots (id, booking_id, service_id, date, slot)
      SELECT gen_random_uuid(), b.id, b.service_id, b.day, s.slot FROM load_bookings b JOIN vendors v ON v.id = b.vendor_id
        CROSS JOIN LATERAL unnest(CASE WHEN v.category IN ('FOOD_CATERING') THEN ARRAY['MORNING', 'LUNCH', 'DINNER']
          WHEN v.category IN ('PHOTOGRAPHY_MEDIA', 'ENTERTAINMENT', 'ACTIVITIES_EXPERIENCES') THEN ARRAY['MORNING', 'AFTERNOON', 'EVENING'] ELSE ARRAY['DAY'] END) AS s(slot)
       WHERE NOT b.cancelled`);

    // One venue each, with five requests waiting for an answer.
    await db.query(`CREATE TEMP TABLE load_venues ON COMMIT DROP AS
      WITH sources AS (SELECT id, row_number() OVER (ORDER BY slug) - 1 AS i, count(*) OVER () AS total FROM (SELECT id, slug FROM venues WHERE status = 'PUBLISHED' ORDER BY slug LIMIT 12) x)
      SELECT s.id AS source_id, gen_random_uuid() AS new_id, o.id AS org_id, o.n FROM load_orgs o JOIN sources s ON s.i = o.n % s.total`);
    await copyParents(db, 'venues', 'load_venues', { id: 'm.new_id', organization_id: 'm.org_id', slug: `left(t.slug, 130) || '-load-own-' || m.n`, name: `t.name || ' ' || m.n`, featured: 'false' });
    for (const table of ['venue_images', 'venue_spaces', 'venue_pricing_rules', 'venue_fees', 'venue_opening_hours']) await copyChildren(db, table, 'venue_id', 'load_venues');
    await db.query(`INSERT INTO booking_requests (id, venue_id, customer_id, status, starts_at, ends_at, timezone, guest_count, event_type, currency, total_minor, deposit_minor, quote, idempotency_key, request_hash, created_at, updated_at)
      SELECT gen_random_uuid(), m.new_id, o.owner_id, 'PENDING', date_trunc('day', now()) + make_interval(days => 30 + g.k, hours => 15), date_trunc('day', now()) + make_interval(days => 30 + g.k, hours => 19),
          v.timezone, 80, 'WEDDING', v.currency, 500000, 100000, '{"lines": []}'::jsonb, 'load-request-' || m.n || '-' || g.k, repeat('0', 64), now(), now()
        FROM load_venues m JOIN venues v ON v.id = m.new_id JOIN load_orgs o ON o.id = m.org_id CROSS JOIN generate_series(1, 5) AS g(k)`);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
  await db.query('ANALYZE');
}
