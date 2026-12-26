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
| API `GET /health/live` | p95 < 20 ms @ 50 VUs | k6 `backend/tests/load/health.k6.js` | ✅ p95 11.28 ms (ready p95 13.96 ms), 0 errors — §10.1 |
| API reads (auth/me, lists) | p95 < 150 ms, p99 < 400 ms @ 100 RPS | k6 | — |
| Login | p95 < 400 ms @ 20 RPS (argon2 bound) | k6 `auth.k6.js` | ✅ p95 336.47 ms at 10 VUs closed-loop (≈14 logins/s achieved, **not** 20 RPS — §10.1); `me` p95 22.08 ms |
| Venue search | p95 < 300 ms with 100k venues | k6 `search.k6.js` + `npm run load:env` (100k cloned venues) | **❌ unresolved** — p95 513 ms at 40 req/s; pool exhaustion at 100 req/s on the dev laptop (§10.1) |
| Availability check | p95 < 100 ms per venue/day | k6 `search.k6.js` | ✅ p95 67 ms at 40 req/s mixed load (100k venues) |
| Booking confirm | p95 < 500 ms; 0 double bookings under 50 concurrent attempts on one slot | k6 `booking-contention.k6.js` + integration (6- and 20-way) | ✅ correctness: exactly 1 × 200 + 49 × 409, 0 unexpected, in 3 of 3 runs. **❌ latency unresolved:** accept p95 566 ms (best run) |
| Error rate under nominal load | < 0.1 % | k6 thresholds | ✅ 0 % in health, auth, stress; search 0 % at 40 req/s |
| DB query p95 | < 50 ms; no sequential scans on tables > 10k rows in hot paths | `pg_stat_statements`, `EXPLAIN` tests | — |

## 2. Frontend

* **Rendering:** App Router server components by default; client components only for interactive islands (forms, status widgets, floor-plan editor). Pages with per-request CSP nonce are dynamically rendered; public marketing/listing pages may move to ISR with nonce-less hashed CSP later (decision documented when made).
* **No prefetch of per-person dynamic pages:** links inside My events (section nav, studio tiles, quick actions) use `prefetch={false}`. Prefetching all ten sections after every navigation and save made each prefetch render the workspace layout (session + workspace lookups): one owner's 20-second journey took 183 API calls and exhausted the per-IP limit (429s, then broken pages). Measured after the change: 56–57 calls for the same journey (WS-E2E-01 ×4 on 2026-12-22), with 0 × 429 and 0 × 5xx.
* **Code splitting:** route-level automatic; heavy modules (`3D floor plan`, map, rich editor, charts) loaded with `next/dynamic` and `ssr: false` only on the routes that use them. Rule: no WebGL/3D library in any shared layout bundle.
* **Bundle budgets:** CI fails if first-load JS of any route exceeds 170 kB gzip (script planned in CI; current numbers recorded from `next build`).
* **Images/video:** `next/image` with explicit `width/height` (CLS), AVIF/WebP, responsive `sizes`, lazy loading below the fold, `priority` only for LCP image. Uploads produce derivatives (thumb 320, card 640, detail 1280, hero 1920) at ingest — never resized on request. Video: HLS renditions + poster image; no autoplay of large media.
* **CDN:** static assets `Cache-Control: public, max-age=31536000, immutable` (hashed filenames); media derivatives via CDN with long TTL and versioned keys.
* **Data fetching:** server-side for initial render; client mutations through the contract-validated API client; avoid waterfalls by parallel `Promise.all` in server components.
* **Fonts:** self-hosted via `next/font`, `display: swap` (font choice deferred with branding).

## 3. Backend

* Async I/O only; CPU-heavy work (argon2) is bounded by rate limits; image processing and email sending go to background jobs.
* **Connection pooling:** `pg` pool via Prisma adapter, `DATABASE_POOL_MAX` (default 10 per instance), `connectionTimeoutMillis` 5 s, idle 30 s; `statement_timeout` (`DATABASE_STATEMENT_TIMEOUT_MS`, default 10 s). Pool size × instances must stay below PostgreSQL `max_connections` minus admin headroom; use PgBouncer (transaction mode) beyond ~4 instances.
* **Write amplification:** session `last_used_at` updated at most every 5 minutes (implemented).
* **Payload discipline:** explicit `select` of columns in Prisma queries; no `SELECT *` of wide rows into responses; compression is applied at the reverse proxy/CDN, not in Node.
* **Timeouts:** HTTP server `requestTimeout` 30 s, `headersTimeout` 10 s, `keepAliveTimeout` 5 s; outbound HTTP (planned) 5 s connect / 10 s total with retries only for idempotent calls.
* **Graceful shutdown:** stop accepting, drain in-flight requests (10 s cap), close pool (implemented).

## 4. PostgreSQL

* **Indexes now:** unique `users.email`, unique `sessions.token_hash`, `sessions(user_id)`, unique `user_tokens.token_hash`, `user_tokens(user_id,type)`, unique `memberships(organization_id,user_id)`, `memberships(user_id)`, `audit_logs(organization_id,created_at)`, `(actor_user_id,created_at)`, `(action,created_at)`.
* **Planned indexes:** `spaces` GIN on facility array / FTS `tsvector`; `spaces(capacity_max)`; PostGIS `GIST(location)` for geo search; `reservations` GiST `(space_id, period)` (also backs the exclusion constraint); `booking_requests(space_id, status)`; `bookings(customer_id, created_at desc)`; partial index `WHERE status='PENDING'` for owner inboxes.
* **Pagination:** keyset/cursor (`ORDER BY created_at DESC, id DESC`, `WHERE (created_at,id) < (...)`); offset banned for unbounded tables. Implemented helper uses id cursor ordered by `(created_at, id)`.
* **N+1 prevention:** Prisma `include`/`select` with relation loading in one query or batched `IN` queries; integration tests assert query counts for list endpoints (Prisma query event counting helper — planned with the first list of nested resources).
* **Query review:** every new hot-path query ships with an `EXPLAIN` snapshot in the PR; `pg_stat_statements` enabled in staging/production.

## 5. Venue search, filtering, availability

**Implemented in Phase 1**
* Listing/search is one parameterized SQL query (`venue.service.ts#search`) that selects only ids, followed by one Prisma read of the lean summary for that page. Filters are indexed predicates on published venues. Ordering is `featured DESC, name, id`, served by the partial index `venues_listing_order_idx`. Pagination is a keyset cursor (`limit + 1`, max 50), not OFFSET. Ratings are aggregated for the whole page with one `groupBy` (no N+1).
* The location filter (`ILIKE` across city, region, country and name, metacharacters escaped) uses `pg_trgm` GIN indexes (migration `20261218120000_venue_search_indexes`). For terms of 3+ characters the matching set is materialized before ordering, so the planner cannot walk the order index across all 100k rows hunting for rare matches.
* `GET /venues` sends `Cache-Control: public, max-age=30` (display only). Availability and quotes send `no-store` and are always computed fresh from the primary.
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
* Accept is a single transaction: all reads first, then `pg_advisory_xact_lock(hashtextextended('booking:venue:<id>', 0))`, then the CAS `PENDING → ACCEPTED`, the booking insert (exclusion constraint), the event and the audit row. The lock serializes writers for one venue only. Without it, 50 concurrent accepts deadlocked on the GiST index (P2034) and every attempt failed — measured, see §10.1. The constraint remains the correctness guarantee; the lock only removes the deadlock.
* Deadlocks/serialization failures (Prisma `P2034`) are retried up to 3 times; constraint violations (`23P01` → 409 `SLOT_UNAVAILABLE`) are never retried.
* Pool exhaustion (`P2028`, pg-pool connect timeout) maps to `503 SERVICE_UNAVAILABLE` instead of 500.
* Login writes (user update, session, audit) share one transaction, so one commit fsync instead of three (login p50 179 → 91 ms sequentially).

## 7. Caching & invalidation

| Data | Layer | TTL | Invalidation | Allowed for correctness decisions? |
|---|---|---|---|---|
| Static assets | CDN | 1 y immutable | content hash | n/a |
| Public venue listing pages | CDN/ISR | 60 s | revalidate on listing update | No |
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
| Load | k6 | `backend/tests/load/auth.k6.js` | 10 VUs login + me | p95 login < 400 ms, me < 150 ms |
| Stress | k6 | `backend/tests/load/stress.k6.js` | ramp to 300 VUs until errors | record breaking point; graceful 429/503, no 500s |
| Spike | k6 | `stress.k6.js` (`SCENARIO=spike`) | 10 → 300 VUs in 10 s | recovery < 30 s |
| Soak | k6 | `stress.k6.js` (`SCENARIO=soak`) | 30 VUs for 2 h | no memory growth > 10 %, stable p95 |
| Booking contention | Vitest integration + k6 | `booking-requests.test.ts` (6- and 20-way) ✅; `booking-contention.k6.js` (50-way) | 50 VUs accept 50 requests for one slot at once | exactly 1 × 200, 49 × 409, 0 other; accept p95 < 500 ms |
| Search / availability / quote | k6 | `backend/tests/load/search.k6.js` | constant arrival `RATE` (default 100 req/s), 60 s, 100k venues | search p95 < 300, detail < 150, availability < 100, quote < 150 ms; 0 dropped |
| Event workspace | k6 | `backend/tests/load/workspace.k6.js` | `VUS` (default 20) load users, each with their own workspace (chosen vendor option + saved alternative + custom item), 1 min: overview, items, budget, note PATCH | overview p95 < 300, items < 300, budget < 200, note < 300 ms; errors < 0.1 % |
| Frontend | Lighthouse CI / Playwright | planned | mobile profile | Core Web Vitals targets above |
| Query plans | Vitest integration (planned) | — | seeded 100k rows | no Seq Scan on hot queries |

Load tests run against a production build with a dedicated database — never against production data.

**Load environment.** `npm run load:env -w @event-platform/backend` (refuses `NODE_ENV=production`):
* resets the isolated `DATABASE_URL_LOAD` database (name must end in `_load`);
* seeds the dev admin and demo venues;
* creates `LOAD_USER_COUNT` verified users with the argon2id-hashed `LOAD_USER_PASSWORD` from `.env`;
* optionally clones venues up to `LOAD_VENUE_COUNT`;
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
| `stress.k6.js` `SCENARIO=soak` | 30 VUs, 2 h | — | ⛔ **not run** in this review | stable p95, no memory growth |

What changed:
* **Health:** `/health` is mounted before the request logger. The response is written directly, with no ETag hashing. Concurrent readiness probes share one in-flight database ping (single-flight); nothing is cached after it settles.
* **Login:** the post-authentication writes are committed in one transaction.
* **Search:** the query was rewritten as keyset SQL with trigram and order indexes. The isolated query takes 6–126 ms on 100k rows, down from a 144 ms parallel sequential scan.
* **Contention:** a per-venue advisory lock plus a retry on P2034. Pool timeouts now return 503.

**Unresolved:**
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
