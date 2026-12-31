# Performance Strategy

Rules:
1. **Targets are hypotheses until measured.** Each target lists its measurement method. The "Evidence" column records only results actually produced by a test run; empty means *not yet measured*.
2. **Correctness before speed.** Availability and booking confirmation always read from the primary database inside a transaction. Cached availability is display-only and never used to decide whether a booking succeeds.
3. Optimize with measurements (profiles, `EXPLAIN (ANALYZE, BUFFERS)`, traces), not guesses.

---

## 1. Measurable targets

| Area | Target | Method | Evidence |
|---|---|---|---|
| LCP (venue search, mobile 4G, p75) | ≤ 2.5 s | Lighthouse CI + RUM (`web-vitals`) | — |
| INP (p75) | ≤ 200 ms | RUM | — |
| CLS (p75) | ≤ 0.1 | Lighthouse CI + RUM | — |
| Initial JS per route (gzip) | ≤ 170 kB first-load | `next build` output, CI budget check | see README "Verification results" |
| API `GET /health/live` | p95 < 20 ms @ 50 VUs | k6 `backend/tests/load/health.k6.js` | ✅ p95 13.81 ms (ready p95 16.54 ms), 0 of 277,888 failed, 2026-12-29 — §10.3 |
| API reads (auth/me, lists) | p95 < 150 ms, p99 < 400 ms @ 100 RPS | k6 | — |
| Login | p95 < 400 ms @ 20 RPS (argon2 bound) | k6 `auth.k6.js` with `-e RATE=20` | ✅ p95 164 ms at 20 sign-ins arriving every second, 0 dropped, 0 failed; `me` p95 3.9 ms — §10.3 |
| Venue search | p95 < 300 ms with 100k venues | k6 `search.k6.js` + `npm run load:env` (100k cloned venues) | ✅ p95 11 ms at 100 req/s, 0 dropped, 0 failed (before: 366 ms at 15 req/s, saturated at 40) — §10.3 |
| Availability check | p95 < 100 ms per venue/day | k6 `search.k6.js` | ✅ p95 7–8 ms at 100 req/s mixed load (100k venues) |
| Booking confirm | p95 < 500 ms; 0 double bookings under 50 concurrent attempts on one slot | k6 `booking-contention.k6.js` + integration (6- and 20-way) | ✅ 7 of 7 runs: exactly 1 × 200 + 49 × 409, 0 unexpected, accept p95 265–421 ms (before: 615 ms) — §10.3 |
| Error rate under nominal load | < 0.1 % | k6 thresholds | ✅ 0 failed requests in every script on 2026-12-29 |
| DB query p95 | < 50 ms; no sequential scans on tables > 10k rows in hot paths | `pg_stat_statements`, `EXPLAIN` tests | — |

## 2. Frontend

* **Rendering:** App Router server components by default; client components only for interactive islands (forms, status widgets, floor-plan editor). Pages with per-request CSP nonce are dynamically rendered; public marketing/listing pages may move to ISR with nonce-less hashed CSP later (decision documented when made).
* **No prefetch of per-person dynamic pages:** links inside My events (section nav, studio tiles, quick actions) use `prefetch={false}`. Prefetching all ten sections after every navigation and save made each prefetch render the workspace layout (session + workspace lookups): one owner's 20-second journey took 183 API calls and exhausted the per-IP limit (429s, then broken pages). Measured after the change: 56–57 calls for the same journey (WS-E2E-01 ×4 on 2026-12-22), with 0 × 429 and 0 × 5xx.
* **No prefetch of vendors and their options either** (2026-12-28): each preloaded card cost an API call for the page title alone and made no click faster (§10.2).
* **Code splitting:** route-level automatic; heavy modules (`3D floor plan`, map, rich editor, charts) loaded with `next/dynamic` and `ssr: false` only on the routes that use them. Rule: no WebGL/3D library in any shared layout bundle.
* **Bundle budgets:** CI fails if first-load JS of any route exceeds 170 kB gzip (script planned in CI; current numbers recorded from `next build`).
* **Images/video:** `next/image` with explicit `width/height` (CLS), AVIF/WebP, responsive `sizes`, lazy loading below the fold, `priority` only for LCP image. Uploads produce derivatives (thumb 320, card 640, detail 1280, hero 1920) at ingest — never resized on request. Video: HLS renditions + poster image; no autoplay of large media.
* **CDN:** static assets `Cache-Control: public, max-age=31536000, immutable` (hashed filenames); media derivatives via CDN with long TTL and versioned keys.
* **Data fetching:** server-side for initial render; client mutations through the contract-validated API client; avoid waterfalls by parallel `Promise.all` in server components.
* **Fonts:** self-hosted via `next/font`, `display: swap` (font choice deferred with branding).

## 3. Backend

* Async I/O only; CPU-heavy work (argon2) is bounded by rate limits; image processing and email sending go to background jobs.
* **Connection pooling:** `pg` pool via Prisma adapter, `DATABASE_POOL_MAX` (default 10 per instance), `connectionTimeoutMillis` 15 s, the same for the start of a transaction, because a hosted database that slept needs seconds to wake up (2026-12-31); connections stay open once opened (`database-pool.test.ts`), with TCP keep-alive; `statement_timeout` (`DATABASE_STATEMENT_TIMEOUT_MS`, default 10 s). Pool size × instances must stay below PostgreSQL `max_connections` minus admin headroom; use PgBouncer (transaction mode) beyond ~4 instances.
* **Write amplification:** session `last_used_at` updated at most every 5 minutes (implemented).
* **Payload discipline:** explicit `select` of columns in Prisma queries; no `SELECT *` of wide rows into responses; compression is applied at the reverse proxy/CDN, not in Node.
* **Timeouts:** HTTP server `requestTimeout` 30 s, `headersTimeout` 10 s, `keepAliveTimeout` 5 s; outbound HTTP (planned) 5 s connect / 10 s total with retries only for idempotent calls.
* **Browser calls through the website (2026-12-29).** Next.js passes `/api` calls on through a pool of open connections that never lets go of one itself. The API hangs up after 5 idle seconds, so a save sent at that very moment was lost (`ECONNRESET`, seen once in a test run and then reproduced: 2–3 of 24 calls timed to that moment). `backend/src/http-server.ts` now announces those connections as too short-lived to use again, so each such call has its own: 0 of 24 lost, and the same speed (600 calls through the website: median 8.3–9.5 ms before, 8.6–10.5 ms after). Server-rendered pages keep sharing connections; `fetch` lets go in time by itself. Test NET-01.
* **Graceful shutdown:** stop accepting, drain in-flight requests (10 s cap), close pool (implemented).

## 4. PostgreSQL

* **Indexes now:** unique `users.email`, unique `sessions.token_hash`, `sessions(user_id)`, unique `user_tokens.token_hash`, `user_tokens(user_id,type)`, unique `memberships(organization_id,user_id)`, `memberships(user_id)`, `audit_logs(organization_id,created_at)`, `(actor_user_id,created_at)`, `(action,created_at)`.
* **Planned indexes:** `spaces` GIN on facility array / FTS `tsvector`; `spaces(capacity_max)`; PostGIS `GIST(location)` for geo search; `reservations` GiST `(space_id, period)` (also backs the exclusion constraint); `booking_requests(space_id, status)`; `bookings(customer_id, created_at desc)`; partial index `WHERE status='PENDING'` for owner inboxes.
* **Pagination:** keyset/cursor (`ORDER BY created_at DESC, id DESC`, `WHERE (created_at,id) < (...)`); offset banned for unbounded tables. Implemented helper uses id cursor ordered by `(created_at, id)`.
* **N+1 prevention:** Prisma `include`/`select` with relation loading in one query or batched `IN` queries; `query-cost.test.ts` records the SQL a page sends and fails when one of the hot pages asks more than it needs.
* **Counts in lists:** never Prisma's `_count` in a list, or for a row that is not looked up by its id. It joins a sub-query that groups the *whole* child table; PostgreSQL narrows that only for a single id. With one million guests on the platform it took 175 ms and three CPU workers to count those of five events, against 0.17 ms through the index. Use `groupBy` with the ids, or a correlated `count(*)` (`PERF-COUNT-01..03`).
* **Indexes Prisma cannot describe:** partial ones are left alone by `prisma migrate dev`; any other index missing from `schema.prisma` is dropped by the next generated migration, without a word. That happened to the four text indexes of the venue search on 2026-12-21. Text indexes are declared in the schema now, and DB-IDX-01/02 fail when one is missing or would be dropped.
* **Query review:** every new hot-path query ships with an `EXPLAIN` snapshot in the PR; `pg_stat_statements` enabled in staging/production.

## 5. Venue search, filtering, availability

**Implemented in Phase 1**
* Listing/search is one parameterized SQL query (`venue.service.ts#search`) that selects only ids, followed by one Prisma read of the lean summary for that page. Filters are indexed predicates on published venues. Ordering is `featured DESC, name, id`, served by the partial index `venues_listing_order_idx`, which also holds the columns the filters read (since 2026-12-30). A date is one bit test on `open_days`. Pagination is a keyset cursor (`limit + 1`, max 50), not OFFSET. Ratings are aggregated for the whole page with one `groupBy` (no N+1).
* The location filter (`ILIKE` across city, region, country and name, metacharacters escaped) reads for terms of 3+ characters (since 2026-12-29): the distinct places off the first columns of `venues_place_order_idx (country, region, city, featured DESC, name, id) INCLUDE (category, max_capacity, event_types, open_days) WHERE status = 'PUBLISHED'` by a skip scan, then only the first page of each matching place from the same index, plus venues named like the term from `venues_name_trgm_idx`. A page costs a few rows per place, not every venue of a popular city. Shorter terms match so much that a walk along the listing order fills the page soon. SRCH-11 compares every combination of filters, page by page, with checking each venue.
* A destination walks only that country's part of `venues_place_order_idx`, one step per place, then reads the first venues of each; vendors have `vendors_place_idx (country, city)` over the published ones (since 2026-12-30). The list of destinations is read with the page and is as long as the number of places, not of listings.
* Listings (`/venues`, `/vendors`, their categories and detail pages) send `Cache-Control: no-cache` with an `ETag` (2026-12-28; before that `public, max-age=30`, which could show a listing for up to 30 seconds after it was taken down or repriced). An unchanged answer is a `304` of a few bytes. Availability and quotes send `no-store` and are always computed fresh from the primary.
* The day-availability view and quotes load the venue with its rules, plus confirmed bookings and blackouts for a ±1-day window only.
* Venue photos are self-hosted and served through the Next image optimizer via `<Picture>` (a plain `<img>` with a `srcset` of optimizer URLs, so no inline `style` is emitted and CSP can forbid style attributes). Images are lazy below the fold; eager and `fetchpriority=high` only for the hero and the first carousel slide. The first request for each size is CPU-heavy while the optimizer cache warms; warm page responses measured 40–370 ms locally (production build, 2026-12-18).
* Fonts are self-hosted at build time with `next/font` (`display: swap`). There are no third-party requests.
* Motion uses only `transform`/`opacity` (GPU-friendly) and is disabled under `prefers-reduced-motion`. Auto-advancing carousels stop when the tab is hidden or the component is off-screen (IntersectionObserver), so they cost nothing while not visible.

**Planned**

* Search filters (capacity range, facilities, accessibility, location radius, price band, date availability) execute in one SQL query with indexed predicates; availability filtering for a date range uses `NOT EXISTS (SELECT 1 FROM reservations r WHERE r.space_id = s.id AND r.period && $range)` backed by the GiST index.
* Facet counts are cached (60 s TTL) because they are display-only.
* Availability calendar responses for a month are computed from rules + exceptions + reservations; cached per `(space_id, month)` for 30 s **for display only**, invalidated on reservation change events. Booking confirmation never consults this cache.
* Text search: PostgreSQL FTS first; move to a dedicated engine only when measurements require it.

## 6. Booking concurrency & transactions

* Short transactions: no network calls (payment, email) inside DB transactions — those go through the outbox.
* Rely on the exclusion constraint rather than `SERIALIZABLE` + retries for slot conflicts; conflicts fail fast with `409`.
* Accept (since 2026-12-29): the request, the venue's buffers and whether the time is already booked are read first, without a transaction, so whoever comes too late is refused at once. Then one transaction: `pg_advisory_xact_lock(hashtextextended('booking:venue:<id>', 0))`, the same check again, the CAS `PENDING → ACCEPTED`, the booking insert (exclusion constraint), the event and the audit row. The lock serializes writers for one venue only. Without it, 50 concurrent accepts deadlocked on the GiST index (P2034) and every attempt failed — measured, see §10.1. The constraint remains the correctness guarantee; the lock only removes the deadlock, and the two checks only save waiting.
* Deadlocks/serialization failures (Prisma `P2034`) are retried up to 3 times; constraint violations (`23P01` → 409 `SLOT_UNAVAILABLE`) are never retried.
* Pool exhaustion (`P2028`, pg-pool connect timeout) maps to `503 SERVICE_UNAVAILABLE` instead of 500.
* Login writes (user update, session, audit) share one transaction, so one commit fsync instead of three (login p50 179 → 91 ms sequentially).

## 7. Caching & invalidation

| Data | Layer | TTL | Invalidation | Allowed for correctness decisions? |
|---|---|---|---|---|
| Static assets | CDN | 1 y immutable | content hash | n/a |
| Public listings (vendors, venues, their options and calendars) | browser copy with an ETag, `Cache-Control: no-cache` | asked again every time | the ETag changes with the row; an unchanged answer is an empty 304 | No |
| Pages already opened | browser memory (Next.js) | until left | links always load the current page; Back shows the kept page and refreshes it in place (`RefreshOnReturn`) | No |
| Search facets | Redis (planned) | 60 s | time-based | No |
| Availability calendar | Redis (planned) | 30 s | reservation change event | **No** |
| Quotes | DB row | 15 min | expiry | Yes (immutable, server-computed) |
| Sessions | DB | — | revoke | Yes (no cache, to make revocation immediate) |

## 8. Background jobs, queues, retries

* pg-boss on PostgreSQL (planned) with the transactional outbox: business transaction writes `outbox_events`; relay publishes jobs.
* Job policy: idempotent handlers keyed by event id; retry with exponential backoff (5 tries: 10 s → ~30 min); dead-letter queue with alerting; per-job timeout (email 30 s, image processing 5 min).
* Jobs: email sending, image derivatives, malware scan, hold expiry sweep (every minute), quote expiry, reminder notifications, session purge (daily).

## 9. Scalability, monitoring, reliability, recovery

* Stateless API instances behind a load balancer; scale horizontally (requires Redis-backed rate limiting first).
* Read replicas for search/reporting reads only; booking/availability decisions always on primary.
* Metrics (planned): RED metrics per route (rate, errors, duration histogram), pool usage, queue depth/lag, DB slow queries; tracing via OpenTelemetry with `requestId` correlation (already on every log line).
* SLOs: availability 99.9 % monthly for API; booking confirmation error budget tracked separately.
* Recovery: RPO ≤ 5 min (WAL archiving), RTO ≤ 1 h; quarterly restore drill.

## 10. Performance testing

| Type | Tool | Script | Profile | Pass criteria |
|---|---|---|---|---|
| Load | k6 | `backend/tests/load/health.k6.js` | ramp to 50 VUs, 1 min | p95 < 20 ms (live), error < 0.1 % |
| Load | k6 | `backend/tests/load/auth.k6.js` | 10 VUs login + me; `-e RATE=20`: 20 sign-ins arriving every second for 1 min | p95 login < 400 ms, me < 150 ms; 0 dropped |
| Stress | k6 | `backend/tests/load/stress.k6.js` | ramp to 300 VUs without pauses, on readiness, venue list, venue search, a venue, a vendor category and a vendor (readiness only before 2026-12-29) | record breaking point; graceful 429/503, no 500s |
| Spike | k6 | `stress.k6.js` (`SCENARIO=spike`) | 10 → 300 VUs in 10 s | recovery < 30 s |
| Soak | k6 | `stress.k6.js` (`SCENARIO=soak`) | 30 VUs for 2 h, one page a second each | no memory growth > 10 % once warm, stable p95 |
| Booking contention | Vitest integration + k6 | `booking-requests.test.ts` (6- and 20-way) ✅; `booking-contention.k6.js` (50-way) | 50 VUs accept 50 requests for one slot at once | exactly 1 × 200, 49 × 409, 0 other; accept p95 < 500 ms |
| Search / availability / quote | k6 | `backend/tests/load/search.k6.js` | constant arrival `RATE` (default 100 req/s), 60 s, 100k venues | search p95 < 300, detail < 150, availability < 100, quote < 150 ms; 0 dropped |
| Event workspace | k6 | `backend/tests/load/workspace.k6.js` | `VUS` (default 20) load users, each with their own workspace (chosen vendor option + saved alternative + custom item), 1 min: overview, items, budget, note PATCH | overview p95 < 300, items < 300, budget < 200, note < 300 ms; errors < 0.1 % |
| Vendors and customers together | k6 | `backend/tests/load/vendor.k6.js` | `VUS` (default 20) vendors and as many customers for 45 s, `BOOKINGS` (5) bookings per second, one vendor publishing and unpublishing, then `RACERS` (40) customers for one car at once | dashboard, listings, bookings, category p95 < 300; one listing, calendars, vendor page < 150; booking < 500 ms; errors < 0.1 %; the marketplace never out of step; exactly 1 booking won |
| Frontend | Lighthouse CI / Playwright | planned | mobile profile | Core Web Vitals targets above |
| Query plans | Vitest integration (planned) | — | seeded 100k rows | no Seq Scan on hot queries |

Load tests run against a production build with a dedicated database — never against production data.

**Load environment.** `npm run load:env -w @event-platform/backend` (refuses `NODE_ENV=production`):
* resets the isolated `DATABASE_URL_LOAD` database (name must end in `_load`);
* seeds the dev admin and demo venues;
* creates `LOAD_USER_COUNT` verified users with the argon2id-hashed `LOAD_USER_PASSWORD` from `.env`;
* optionally clones venues up to `LOAD_VENUE_COUNT`;
* optionally adds `LOAD_VENDOR_COUNT` vendor businesses, one per load user, each with `LOAD_VENDOR_LISTINGS` (default 4) listings and `LOAD_VENDOR_BOOKINGS` (default 300) bookings, for `vendor.k6.js`;
* starts the compiled API on `LOAD_API_PORT` (4300). Rate limits are raised for that process only, so k6 measures the service rather than the limiter. Production limits are unchanged.

Run k6 with `docker run --rm --network host -v "$PWD/backend/tests/load:/scripts:ro" -e LOAD_USER_PASSWORD -e SEED_ADMIN_EMAIL -e SEED_ADMIN_PASSWORD grafana/k6 run /scripts/<script>.js`. Scripts read credentials only from the environment.

### 10.1 Recorded results

All runs took place on 2026-12-18 on the developer laptop: 4 CPUs, 7.8 GB RAM, 5400 rpm HDD, PostgreSQL in Docker with 128 MB `shared_buffers`, and a load average of 5–12 from other applications. Commit fsync on this disk costs 4–177 ms. The figures are evidence from this machine, not capacity planning numbers.

| Script | Profile | Before this review | After | Target |
|---|---|---|---|---|
| `health.k6.js` | 50 VUs, 1 min | live p95 26.42 ms ❌, ready p95 53.13 ms, 1,735 req/s | **live p95 11.28 ms ✅, ready p95 13.96 ms ✅**, 5,398 req/s, 0 errors | live < 20 ms |
| `auth.k6.js` | 10 VUs, 45 s | login p95 1.08 s ❌, me p95 19 ms | **login p95 336.47 ms ✅, me p95 22.08 ms ✅**, 0 errors | login < 400 ms @ 20 RPS, me < 150 ms |
| `search.k6.js` (100k venues) | `RATE=100` | p95 ≈ 10 s, pool exhausted ❌ | a later run still saturated: ≈40 % errors from pool exhaustion ❌ | search p95 < 300 ms |
| `search.k6.js` (100k venues) | `RATE=40` | — | availability p95 67 ms ✅, detail 60 ms ✅, quote 69 ms ✅, **search 513 ms ❌**, 0 errors, 0 dropped | as above |
| `booking-contention.k6.js` | 50 VUs, same slot | 0 accepted, 50 unexpected (deadlock P2034, pool P2028, statement timeout) — **no double booking** | 3 of 3 runs: 1 × 200, 49 × 409, 0 unexpected, one booking per run; accept p95 982 → 680 → **566 ms ❌** | exactly 1 winner; p95 < 500 ms |
| `stress.k6.js` | 2 m → 100, 3 m → 300, 1 m → 0 VUs | — | 1,908,056 requests, 0 failed, no 5xx, p95 53.84 ms, 5,281 req/s ✅ | no 500s |
| `stress.k6.js` `SCENARIO=spike` | 10 → 300 VUs in 10 s | — | 688,791 requests, `no_5xx_except_503` 100 % ✅, p95 72.7 ms; 1 request counted as failed (cause not determined; it was not a 5xx other than 503) | graceful |
| `workspace.k6.js` (2026-12-22) | 20 VUs, 60 s; each VU's own workspace (chosen Saba option, saved alternative, custom item) | — | 5,681 requests, **0 failed**, 1,395 iterations (83.9 req/s): budget p95 **193 ms ✅**, items (plan + price re-check) p95 **202 ms ✅**, overview p95 **317 ms ❌**, note save p95 **361 ms ❌**. Load average 3–4 with 558 MB RAM available | overview < 300, items < 300, budget < 200, note < 300 ms |
| `stress.k6.js` `SCENARIO=soak` | 30 VUs, 2 h | — | not run in this review; passed on 2026-12-29 (§10.3) | stable p95, no memory growth |

What changed:
* **Health:** `/health` is mounted before the request logger. The response is written directly, with no ETag hashing. Concurrent readiness probes share one in-flight database ping (single-flight); nothing is cached after it settles.
* **Login:** the post-authentication writes are committed in one transaction.
* **Search:** the query was rewritten as keyset SQL with trigram and order indexes. The isolated query takes 6–126 ms on 100k rows, down from a 144 ms parallel sequential scan.
* **Contention:** a per-venue advisory lock plus a retry on P2034. Pool timeouts now return 503.

**Unresolved then; items 1–4 and 6 were settled on 2026-12-29 (§10.3):**
1. **Search p95 at 100k venues.** The cause is a mix of four factors:
   * The cloned dataset is degenerate: each city matches about 10k rows, which is far less selective than real data.
   * The HDD.
   * Memory pressure: about 1.4 GB was free.
   * 128 MB `shared_buffers`.

   An expression trigram index was tried and dropped: it took 21 s to read cold. Re-measure on CI-class hardware with SSD storage and a realistic distribution before adding more mechanisms, such as a search engine or result caching.
2. **Accept p95 under 50-way contention on one slot.** The 49 losers are necessarily serialized behind the lock and the winner's commit. On this disk each commit costs up to about 177 ms. Correctness holds.
3. **Login throughput.** The closed-loop run reached about 14 logins/s at 10 VUs, not the 20 RPS that the target names. An open-model run at 20 req/s has not been done.
4. **The soak profile** has not been run.
5. **The 20-way integration test** (`BKG-09 / PERF-06`) passes with or without the lock, so it does not reproduce the deadlock. The k6 run is the evidence for the fix.
6. **Workspace overview and note save, at 20 concurrent planners, slightly exceed their p95 targets.** Overview: 317 ms against 300 ms. Note save: 361 ms against 300 ms. There were no errors.
   * The overview combines the plan and its price re-check with eight further queries.
   * A note save is a versioned write that also records activity, and each commit costs 4–177 ms on this HDD.
   * The targets were not relaxed.
   * Next steps: measure on SSD/CI-class hardware first. If the gap remains, serve the overview's plan section from the same request as the items read, or debounce note autosave on the client.

### 10.2 Vendor website and marketplace together (2026-12-28)

Same laptop as §10.1. Load average 1.5–3.7 before and after the runs.

**`vendor.k6.js`, code before and after this phase.** 40 businesses with 12 listings and 400 bookings each; 20 vendors and 20 customers for 45 s, 5 bookings per second, then 40 customers for one car. "After" is the slowest of three runs in a row with the final code.

| p95 in ms | Before | After | Target |
|---|---|---|---|
| Dashboard | 667 ❌ | **138** | 300 |
| Listings of a business | 396 ❌ | **112** | 300 |
| Bookings of a business | 396 ❌ | **97** | 300 |
| One listing in the editor | 224 ❌ | **96** | 150 |
| Vendor's calendar | 221 ❌ | **95** | 150 |
| Category page | 281 | **109** | 300 |
| Category page for a date | 316 ❌ | **126** | 300 |
| Vendor's public page | 270 ❌ | **75** | 150 |
| Calendar of one option | 253 ❌ | **84** | 150 |
| Booking | 456 | **186** | 500 |
| Requests per second | 90.8 | **126–129** | – |

After, all three runs: 18,970 requests, 0 failed. Each time 40 customers wanted one car: 1 booked, 39 refused, 0 unexpected. The marketplace never disagreed with a vendor who had just published or unpublished. All thresholds met.

**Runs that did not go like that:**
* The first run with the final code missed one target: booking p95 3.64 s (median 188 ms), everything else within its target, 0 failed. It started right after the test data had been created, and PostgreSQL was writing that data to this slow disk: a checkpoint with a 6.0 s sync falls exactly into the run's first seconds. Reads do not wait for the disk, bookings do. On an SSD this is a matter of milliseconds.
* An intermediate version of the code, with other programs busy, measured a dashboard p95 of 318–499 ms.
* The first run of the old code, with memory and swap full, measured a dashboard p95 of 1,300 ms and 0.66 % failed requests. The customer who won the race got a 500 although the booking was saved, because the answer was read on a second connection. The answer is now built inside the same transaction.

**What changed:**
* The dashboard, bookings and counts are one statement per kind of booking with their photos and customers joined in, instead of a query per part. The dashboard alone went from 37 to 19 ms.
* Two indexes start with the vendor (`vendor_booking_indexes`).
* Database connections stay open once they are opened (up to `DATABASE_POOL_MAX`). They used to be closed after 30 quiet seconds, and one page needs several at once. In a browser run one page failed because a new connection took more than 5 s on the busy disk.
* Person and businesses, and a listing and its calendar, load side by side. Vendor pages without a session cookie ask the API nothing.

**The rate limit with a crowd, through the web server, production limits (300 requests per minute and visitor):**

| | Result |
|---|---|
| 40 visitors at once | 908 pages and 908 browser calls, all 200, no 429 |
| One flooder at the same time | 600 answered in 70 s (exactly 300 per minute), 4,172 × 429; the others noticed nothing |
| Pages | median 43 ms, p95 172 ms |
| Browser calls | median 15 ms, p95 51 ms |

**Pages, production build, one visitor** (median of three loads after the first; a few runs differ by up to 30 %). "Before" was measured on the development database, "after" on the test database with the same sample listings.

| Page | Server answer before → after, ms | API calls before → after |
|---|---|---|
| Explore | 202 → 53 | 4 → 3 |
| Transportation | 61 → 40 | 3 → 1 |
| A vendor | 52 → 34 | 4 → 1 |
| One of its options | 39 → 26 | 4 → 2 |
| Vendor dashboard | 114 → 75 | 3 → 3 |
| Vendor's listings | 56 → 58 | 3 → 3 |
| Vendor's availability | 130 → 99 | 5 → 5, now side by side |
| Vendor's bookings | 67 → 48 | 3 → 3 |

First paint stayed where it was: 130–220 ms on the customer side, 230–450 ms on the vendor side.

**From the click to the new page:**

| Click | Local | With 60 ms network delay |
|---|---|---|
| Explore → category | 127 ms | 152 ms |
| Category → vendor | 103 ms | 204 ms |
| Vendor → option | 167 ms | 206 ms |
| Dashboard → listings, bookings, availability | 98, 79, 148 ms | – |
| Listings → editor | 145 ms | – |

**Cards no longer preload the vendor behind them.** Next.js prepared every card that scrolled into view, and for that asked the API for the whole vendor to learn the page title. Reading a page to its end cost 12 API calls on Explore, 8 on Transportation and 4 on a vendor's page; it now costs 3, 1 and 1. The clicks above took the same time with and without it (MKT-E2E-04 keeps it so).

### 10.3 The targets that were still open (2026-12-29)

Same laptop as §10.1: spinning disk, 128 MB `shared_buffers`, the load generator and an editor on the same four cores, load average 2–5. "Before" is the build of 2026-12-28, measured on the same database minutes earlier. No target, limit or threshold was changed.

| Script | What | Before | After | Target |
|---|---|---|---|---|
| `search.k6.js`, 100,000 venues | search p95 at 15 req/s | 366 ms ❌ | **26 ms** | 300 ms |
| | search p95 at 40 req/s | 9.6–11.1 s, 367–556 requests never sent ❌ | **19 ms** | 300 ms |
| | search p95 at 100 req/s | – | **11 ms**, 0 dropped (twice) | 300 ms |
| | availability, detail, quote at 100 req/s | 7–8 s at 40 req/s ❌ | **8, 9, 8 ms** | 100, 150, 150 ms |
| `booking-contention.k6.js` | 50 confirmations of one slot, p95 | 615 ms ❌ | **265–421 ms**, 7 runs | 500 ms |
| | who gets it | 1 of 50 | 1 of 50, every run | exactly 1 |
| `workspace.k6.js`, 20 planners without pauses | overview p95 | 316 ms ❌ | **245–276 ms** | 300 ms |
| | choices p95 | 250 ms | **178–194 ms** | 300 ms |
| | budget p95 | 230 ms ❌ | **138–179 ms** | 200 ms |
| | saving a note p95 | 291 ms | **237, 244 ms**; 307 ms ❌ in the first run after a start | 300 ms |
| | requests per second | 77 | **88–92** | – |
| `workspace.k6.js`, repeated 2026-12-30, three runs of 45 s | overview; items; budget; note p95 | – | first run after a start **375 ❌; 234; 219 ❌; 314 ❌ ms**; second **259; 200; 156; 223 ms**; third **261; 206; 163; 193 ms**; 0 of about 12,800 failed | 300; 300; 200; 300 ms |
| `auth.k6.js` | sign-in p95, 10 people in turn | – | **217 ms**, `me` 16 ms | 400, 150 ms |
| `auth.k6.js -e RATE=20` | sign-in p95, 20 arriving every second | never measured | **164 ms**, `me` 4 ms, 0 dropped | 400, 150 ms |
| `health.k6.js` | live, ready p95 | – | **14, 17 ms**, 4,631 req/s, 0 failed | 20, 50 ms |
| `vendor.k6.js`, two runs | slowest of the reads; booking | – | **133 ms**; **312 and 170 ms** | 150–300; 500 ms |
| `stress.k6.js`, six pages, up to 300 visitors without pauses | failures | – | **0 of 108,285**, no 5xx; 301 req/s is what one process gives, p95 1.2 s then | no 5xx |
| `SCENARIO=spike` | failures | – | **0 of 52,701**, no 5xx; median 46 ms, p95 1.5 s | no 5xx |
| `SCENARIO=soak`, 30 visitors, 2 h | failures, memory | never run | **0 of 213,295 failed**, p95 26 ms (median 8 ms); memory 316 MB at the start, 265 to 274 MB over the last 90 minutes | stable |

**Why it had been slow, and what changed:**
* **Venue search had lost its text indexes.** The generated migration of 2026-12-21 dropped all four, because `schema.prisma` did not mention them. Every location search read all 100,000 venues, and at 40 a second they used up the database connections, which held up everything else. The search now reads a place index (§5), the name index is back and declared, and DB-IDX-01/02 watch over both.
* **Lists counted everybody's rows** (§4): My Events, suggestions, ideas, venue search and page, a business's listings. Invisible with today's data; at a million guests it would have cost 175 ms for each such count.
* **Confirming a request** checks for a taken time before it opens a transaction and queues (§6).
* **Events:** who is asking is found in one query instead of four, on every signed-in request; the overview reads the event once instead of three times; checking prices reads the options that were chosen, not everything their vendors offer; a note is written first and then read once instead of twice.

**What the runs also showed:**
* **p95 hid a search that never finished (found and fixed 2026-12-30).** About 1 request in 2,000 at 100 req/s ended at the 10 s statement limit while p95 was 10 ms. A date was checked by asking the opening hours of one venue after another; where all 10,000 venues of a place were closed that weekday, that read about 4,000 index pages from all over the disk. The open weekdays now lie on the venue (`open_days`, kept in step by the trigger `venue_open_days_sync`), and both search indexes hold every column the filters read. Measured from an empty cache on this spinning disk, 100,000 venues: Paris on a Sunday 27.7 s → 0.04 s (4,078 → 213 pages read); gardens anywhere on a Monday 27.4 s → 0.14 s; villas for 500 guests, of which there are none, 0.14 s. Through the API all 6,300 combinations of place, guests and weekday answered. At 100 req/s: p95 9 ms, slowest 17 ms, 0 failed; in the first minute after emptying the caches p95 was 4 s, then 0.26 s, with 0 failed, until this disk had read everything back. SRCH-12, SRCH-13 and DB-IDX-03 watch over it.
* A save waits for the disk: one safe write takes 11–45 ms here by itself (`pg_test_fsync`). `synchronous_commit` stays on; on an SSD the wait nearly disappears.
* The race script used to look for the winner in the venue's inbox, which returns the first 200 requests, waiting ones first. After five races on one database the winner was no longer among them and the script reported 0, although the database had exactly one booking per race. It now asks for each of the 50 requests as its customer.
