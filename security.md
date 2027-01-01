# Security Specification

Principles:
1. **The backend enforces every permission independently.** Frontend checks are UX only.
2. **Deny by default.** Routes are private unless explicitly public; permissions are allow-lists.
3. **Defense in depth.** Every critical invariant (no double booking, ledger integrity, tenant isolation) is enforced at the database layer as well as in application code.
4. **Least data.** Collect, return and log the minimum.
5. **Every control has an executable test.** Test IDs (`SEC-…`) are tracked in `traceability-matrix.md`. Status: ✅ implemented + test passing, 🕓 planned (test specified as `it.todo`), ⛔ blocked (needs infrastructure not yet present).

Format per area: **Threats → Attack scenarios → Prevention → Implementation controls → Test requirements.**

---

## 1. Authentication

**Threats:** credential stuffing, brute force, password-hash theft, account enumeration, session hijacking/fixation, token replay, weak reset flows.

**Attack scenarios**
* Attacker replays leaked credential lists against `/auth/login`.
* Attacker probes `/auth/register` or `/auth/password/forgot` to learn which emails have accounts.
* Attacker steals a DB backup and tries to crack hashes or reuse session tokens.
* Attacker plants a known session id in a victim's browser before login (fixation).
* Attacker reuses a password reset link from an old email.

**Prevention / controls**
| Control | Implementation | Status |
|---|---|---|
| argon2id hashing (m=19456 KiB, t=2, p=1) | `backend/src/lib/password.ts` | ✅ |
| Password length 12–128, NFKC-normalized not required (byte-exact) | `shared/src/schemas/auth.ts` | ✅ |
| Breached-password check (k-anonymity range API) | — | 🕓 |
| Generic `401 INVALID_CREDENTIALS` for unknown email / wrong password / locked / suspended | `auth.service.ts` | ✅ |
| Dummy hash verification for unknown emails (timing) | `auth.service.ts` | ✅ |
| Per-account lockout after N **consecutive** failures (counter resets on success) | `users.failed_login_count`, `locked_until` | ✅ |
| Per-IP auth rate limit | `middleware/rate-limit.ts` | ✅ |
| Register & forgot-password return identical `202` regardless of existence | `auth.routes.ts` | ✅ |
| Opaque 256-bit session token, only SHA-256 stored | `lib/crypto.ts`, `sessions.token_hash` | ✅ |
| New session per login (fixation) ; revoke on logout ; revoke all on password reset | `session.service.ts` | ✅ |
| Absolute + idle session expiry | `SESSION_TTL_HOURS`, `SESSION_IDLE_TIMEOUT_MINUTES` | ✅ |
| Email verification & reset tokens: random, hashed, single-use, expiring (24h / 30m) | `user_tokens` | ✅ |
| **No email is sent, so no address is confirmed** (product decision, 2026-12-30): customers book, and vendors publish, right after signing up. Signing in is unchanged: password hashing, lockout, sessions, CSRF and roles. Accepted with it: made-up accounts can book, somebody can sign up with an address that is not theirs, and signing up followed by signing in shows whether an address was taken (as for vendors since 2026-12-28). `email_verified_at` stays empty, so nothing treats such an address as proven. With `EMAIL_DELIVERY=log`, booking requires a verified email again; production refuses that value | `authorize.ts`, `email-off.test.ts` | ✅ |
| Reset links made by the operator (`npm run reset-link`): needs access to the server; 256-bit token, stored as a hash, once, 24 hours, revokes all sessions, audited with `by: operator`. The operator has to check who is asking | `auth.service.ts` | ✅ |
| MFA readiness: `mfa_enabled` column; step-up design | schema | ✅ (column) / 🕓 TOTP + WebAuthn |
| Re-authentication for password/email change | — | 🕓 |

**Test requirements**
* SEC-AUTH-01 stored hash is argon2id and never equals password ✅
* SEC-AUTH-02 wrong password and unknown email return identical status/body ✅
* SEC-AUTH-03 lockout after N consecutive failures; correct password rejected while locked; unlock after window ✅
* SEC-AUTH-04 register response identical for new and existing email ✅
* SEC-AUTH-05 session token stored only as hash ✅
* SEC-AUTH-06 logout revokes session (subsequent `/me` → 401) ✅
* SEC-AUTH-07 expired / idle / revoked sessions rejected ✅
* SEC-AUTH-08 reset token single-use, expires, revokes all sessions ✅
* SEC-AUTH-09 verification token single-use and expires ✅
* SEC-AUTH-10 suspended user cannot log in and existing sessions stop working ✅
* SEC-AUTH-11 login creates a fresh session token every time ✅

## 2. Authorization, ownership, IDOR/BOLA, multi-tenancy

**Threats:** horizontal privilege escalation (reading another tenant's data by changing an ID), vertical escalation (user → admin, staff → owner), mass assignment of `role`/`organizationId`.

**Attack scenarios**
* A STAFF member calls `GET /organizations/{otherOrgId}/members` with a different org id.
* A customer changes `bookingId` in a URL to read someone else's booking.
* A user sends `{"platformRole":"ADMIN"}` in a register body.

**Prevention / controls**
| Control | Implementation | Status |
|---|---|---|
| Central permission matrix | `shared/src/authz/permissions.ts` | ✅ |
| `requireAuth`, `requirePlatformRole`, `requireOrgPermission` middleware | `backend/src/middleware/authorize.ts` | ✅ |
| Tenant-scoped queries (`WHERE id AND organization_id`) | services | ✅ for organizations; mandatory pattern for all modules |
| Non-member → 404, member without permission → 403 | `authorize.ts` | ✅ |
| Strict Zod schemas (`.strict()`) reject unknown fields → no mass assignment | `shared/src/schemas` | ✅ |
| UUID validation on path params before DB access | `shared/src/schemas/common.ts` | ✅ |
| PostgreSQL Row-Level Security as a second layer for tenant tables | — | 🕓 (evaluate when tenant tables land) |

**Test requirements**
* SEC-AUTHZ-01 unauthenticated → 401 on every protected route ✅
* SEC-AUTHZ-02 non-member reading another org → 404 ✅
* SEC-AUTHZ-03 STAFF lacking `members:read` → 403 ✅
* SEC-AUTHZ-04 non-admin on `/admin/*` → 403 ✅
* SEC-AUTHZ-05 unknown fields (e.g. `platformRole`) → 400 ✅
* SEC-AUTHZ-06 permission matrix unit tests (every role × permission) ✅
* SEC-AUTHZ-07 list endpoints return only caller's tenant data ✅
* Every planned module: cross-tenant read/write/delete tests 🕓 (in `backend/tests/specs/*.todo.test.ts`)

## 3. Injection & request forgery (SQLi, XSS, CSRF, SSRF, command injection, path traversal)

| Threat | Scenario | Control | Status |
|---|---|---|---|
| SQL injection | `email=' OR 1=1--` | Prisma parameterized queries only; `$queryRawUnsafe` banned (ESLint `no-restricted-properties`); raw SQL only via tagged `$queryRaw` | ✅ |
| Stored/reflected XSS | Venue description containing `<script>` | React escapes by default; `dangerouslySetInnerHTML` banned by lint; strict nonce CSP; API serves `application/json` with `nosniff` | ✅ |
| Rich text XSS | Future rich descriptions | Server-side sanitization allow-list (planned) | 🕓 |
| CSRF | Malicious site auto-posts to `/auth/logout` or future `/bookings` | SameSite=Lax cookie + per-session CSRF token header + Origin allow-list + JSON-only content type | ✅ |
| Login CSRF | Attacker logs victim into attacker account | Origin allow-list + JSON content-type requirement on login | ✅ |
| SSRF | User-supplied image URL fetched by server | Server never fetches user URLs; future fetchers use allowlisted hosts, block private ranges, no redirects | ✅ (no fetch paths) / 🕓 fetcher |
| Command injection | Filename passed to shell | No `child_process` with user input; lint ban on `child_process` in `src/` | ✅ |
| Path traversal | `../../etc/passwd` as file key | Storage keys are server-generated UUIDs; user filenames stored as metadata only | 🕓 (uploads) |
| Prototype pollution | `{"__proto__":{...}}` | Zod strict object parsing produces fresh objects; unknown keys rejected | ✅ |

**Tests:** SEC-INJ-01 SQL-meta characters in email are rejected/handled ✅; SEC-INJ-02 `__proto__` payload rejected ✅; SEC-CSRF-01 missing CSRF header → 403 ✅; SEC-CSRF-02 wrong CSRF token → 403 ✅; SEC-CSRF-03 disallowed Origin → 403 ✅; SEC-CSRF-04 non-JSON content type → 415 ✅; SEC-XSS-01 CSP header with nonce present on pages ✅ (e2e).

## 4. API security, input validation, rate limiting, request limits

| Control | Value | Status |
|---|---|---|
| JSON body limit | `100kb` (`REQUEST_BODY_LIMIT`) → `413` | ✅ |
| URL-encoded/multipart parsers | not mounted (uploads go direct to storage) | ✅ |
| Validation | Every body/query/param parsed with shared Zod schema; failures → `400 VALIDATION_ERROR` with field paths, no echo of values | ✅ |
| Global API rate limit | `RATE_LIMIT_MAX` (300) per `RATE_LIMIT_WINDOW_MS` for every **visitor**: a signed-in person by their account, anyone else by their address → `429` + `RateLimit-*` headers. The session is checked first, so a made-up cookie counts by address | ✅ |
| Ceiling per address | `ADDRESS_RATE_LIMIT_MAX` (default 10 × the above) for everyone behind one address together, counted before the session is looked up, so a flood never reaches the database | ✅ |
| Auth rate limit | `AUTH_RATE_LIMIT_MAX` per window per address, never per account | ✅ |
| Which visitor a request is for | See *Visitors behind the web server* below | ✅ (2026-12-28; before that all visitors shared one budget) |
| Shared rate-limit store across instances | Redis store | ⛔ until Redis is introduced; single-instance only |
| Pagination caps | `limit` 1..100 | ✅ |
| Server timeouts | `requestTimeout`, `headersTimeout`, `keepAliveTimeout` set on HTTP server | ✅ |
| Malformed JSON | `400 MALFORMED_JSON` (no parser internals leaked) | ✅ |
| `X-Powered-By` | disabled | ✅ |
| Trust proxy | `TRUST_PROXY` explicit hop count; API must not be publicly reachable bypassing the proxy | ✅ (config) |

**Visitors behind the web server (2026-12-28).** Browsers only talk to the Next.js server; it renders pages and passes `/api` calls on. To the API all of that comes from one address, so every visitor used to share one budget of 300 requests a minute. Now:

* The web server sends `x-client-address` (the visitor) together with `x-web-key` (`WEB_API_KEY`) on every call: server-rendered pages (`lib/server-api.ts`), browser calls on their way through (`src/proxy.ts`) and photos (`app/photos/[id]`). `src/proxy.ts` drops both headers when a browser sends them.
* The API believes the address only with the right key (compared in constant time) and only if it is a valid IP address (`middleware/client-address.ts`). Otherwise it uses the address of the connection. A browser that reaches the API directly can therefore not choose its address, and neither header is ever sent back.
* The web server reads the visitor from `X-Forwarded-For`, counting `WEB_TRUSTED_PROXIES` from the right. What a visitor writes into that header stands further left and is ignored. With `0` it passes no address on; calls without one share a larger budget of their own instead of counting against a visitor.
* The same address is used in the audit log and for sign-in limits.
* In production the API does not start without `WEB_API_KEY`, and logs a warning if calls arrive with the key but without an address (`WEB_TRUSTED_PROXIES` not set), or without the right key (`WEB_API_KEY` missing or different on the web server; RATE-11).

**Tests:** SEC-API-01 oversize body → 413 ✅; SEC-API-02 malformed JSON → 400 ✅; SEC-API-03 rate limit → 429 ✅; SEC-API-04 limit >100 rejected ✅; SEC-API-05 unknown route → 404 envelope ✅; SEC-API-06 500 responses contain no stack/DB message ✅; RATE-01..10 (own budget per person and per address, forged headers and keys, ceiling, sign-in limit, photos, uploads, required key) ✅; RATE-WEB-01..06 (what the web server sends) ✅.

## 5. Cookies, CORS, CSP, HSTS, headers

| Header / setting | API | Frontend | Status |
|---|---|---|---|
| `sid` cookie | `HttpOnly; SameSite=Lax; Path=/; Secure` (prod) | — | ✅ |
| `csrf_token` cookie | `SameSite=Lax; Path=/; Secure` (prod), readable by JS by design | — | ✅ |
| CORS | explicit `CORS_ORIGINS` allow-list, `credentials: true`, no wildcard | same-origin via rewrite | ✅ |
| CSP | `default-src 'none'; frame-ancestors 'none'` (JSON API) | nonce-based `script-src 'self' 'nonce-…' 'strict-dynamic'`, `style-src 'self' 'nonce-…'`, `style-src-attr 'none'`* (production), `img-src 'self' blob: data:`, `font-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `form-action 'self'` | ✅ |
| HSTS | `max-age=31536000; includeSubDomains` in production | same | ✅ |
| `X-Content-Type-Options: nosniff` | ✅ | ✅ | ✅ |
| `Referrer-Policy: strict-origin-when-cross-origin` / `no-referrer` (API) | ✅ | ✅ | ✅ |
| `X-Frame-Options: DENY` | ✅ | ✅ | ✅ |
| `Permissions-Policy` | — | camera/mic/geolocation disabled | ✅ |
| `Cross-Origin-Opener-Policy: same-origin` | ✅ | — | ✅ |

\* **Relaxation removed (Phase 1 review, 2026-12-18).** Phase 1 allowed `style-src-attr 'unsafe-inline'` because `next/image` writes inline `style` attributes. All images now render through `<Picture>`, a plain `<img>` whose `srcset` points at the same-origin optimizer (`/_next/image`). No component writes a `style` attribute: the 3D carousel moves through the Web Animations API, and autoplay progress uses CSS animations with `data-playing`. So production sends `style-src-attr 'none'`. Development keeps `'unsafe-inline'` only because the Next dev overlay needs it.
* The image optimizer accepts only `localPatterns` `/venues/**`, `/vendors/**` and `/photos/**` (photos vendors uploaded) with no query string and `qualities: [75]`. Arbitrary URLs and quality values are rejected, which closes the optimizer as an SSRF or resource-amplification surface.
* Fonts are self-hosted at build time by `next/font`, so there are no third-party requests at runtime.

Evidence:
* `FU/form-and-csp.test.ts`: production policy contains `style-src-attr 'none'` and no `unsafe`.
* `FE/foundation.spec.ts`.
* `FE/phase1.spec.ts` (SEC-CSP-E2E), across seven pages:
  * the header carries `style-src-attr 'none'`;
  * the server HTML contains no `style=` attribute;
  * the hydrated DOM has none, except Next's `<next-route-announcer>`, which the framework positions through the CSSOM (CSP does not govern CSSOM changes);
  * the console reports no CSP violation.

**Tests:** SEC-HDR-01 API security headers ✅; SEC-HDR-02 cookie flags (HttpOnly, SameSite, Secure in production config) ✅; SEC-HDR-03 CORS rejects unknown origin ✅; SEC-HDR-04 frontend CSP/nonce headers (Playwright) ✅.

## 6. Booking integrity, race conditions, pricing [IMPLEMENTED in Phase 1, except where marked]

**Threats:** two customers confirm the same slot concurrently; client tampers with price; replayed confirmation; owner accepts overlapping requests; time-zone confusion; a venue manager confirming another organization's request (IDOR).

**Controls**
* ✅ PostgreSQL exclusion constraint `bookings_no_overlap`: `EXCLUDE USING gist (venue_id WITH =, tstzrange(block_starts_at, block_ends_at, '[)') WITH &&) WHERE (status = 'CONFIRMED')` (`btree_gist`). The block period includes set-up/clean-up buffers. The database is the final authority; `23P01` → `409 SLOT_UNAVAILABLE` and the whole confirmation transaction rolls back.
* ✅ Booking **requests do not hold inventory**; only a confirmed booking blocks the calendar. Saved venues (Maybe / My Choices) never reserve anything.
* ✅ Half-open ranges; venue-local wall times converted with the venue's IANA time zone; DST-gap times rejected (`400`).
* ✅ Compare-and-set transitions: `UPDATE … SET status='ACCEPTED' WHERE id=$1 AND status='PENDING'` — zero rows → `409 INVALID_STATE_TRANSITION`; requests whose start has passed cannot be confirmed.
* ✅ Object-level scoping: requests are looked up by `id` **and** `venue.organizationId = :orgId`; non-members get `404`, STAFF (read-only) get `403`; customers only see their own requests/bookings/events (`404` otherwise).
* ✅ Price is **never** accepted from the client: strict schemas reject price fields (`400`); the server recomputes availability and price on every quote and request and stores the quote snapshot on the request. `expectedTotalMinor` is used only to detect drift (`409 PRICE_CHANGED`), never as the price.
* ✅ Money in integer minor units with banker's rounding.
* ✅ `Idempotency-Key` required for booking requests (scoped per customer; stores a SHA-256 request hash; replay returns the original request, a different body → `422 IDEMPOTENCY_KEY_REUSED`; concurrent duplicates resolved by a unique index).
* 🕓 Stored, expiring quote tokens; request expiry; cancellations and refunds.

* ✅ **Contention hardening (2026-12-18).** Under 50 concurrent accepts for one slot, the old path deadlocked on the GiST index and every attempt failed: 0 accepted, 50 errors. No double booking occurred, but legitimate confirmation was denied. Three changes fixed this:
  * Accept now takes a transaction-scoped advisory lock per venue (`pg_advisory_xact_lock`) after its reads and before any write.
  * Deadlocks (`P2034`) are retried up to 3 times.
  * Pool or transaction timeouts (`P2028`, pg-pool connect timeout) return `503`, not `500`.

  The exclusion constraint stays the final authority, and the lock is an availability measure only. k6 `booking-contention.k6.js` gave exactly 1 × 200 and 49 × 409 with 0 unexpected responses in 3 of 3 runs, and one booking per run.

**Tests ✅:** `backend/tests/integration/booking-requests.test.ts` (6 parallel confirmations → exactly 1 success + 5 × `409`, losers rolled back; buffers and back-to-back; IDOR; idempotency incl. concurrency; drift; past-start), `venues.test.ts` (price fields rejected; quotes advisory), `database.test.ts` (constraint present), `shared/tests/pricing.test.ts`, `availability.test.ts`, `zoned-time.test.ts`. Additional evidence: the 20-way accept race (`BKG-09 / PERF-06`) and `backend/tests/unit/error-handler.test.ts` (P2028 and pool timeout → 503). **Pending 🕓:** expiry, cancellation (`backend/tests/specs/bookings.todo.test.ts`).

## 6a. Development test account (Phase 1)

* Credentials come **only** from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` in the git-ignored root `.env`; nothing is hard-coded. `.env.example` contains a placeholder email and an **empty** password.
* `npm run db:seed` validates the password against the platform policy, rejects placeholder-looking values, hashes with argon2id, and never prints the password.
* The seed refuses to run when `NODE_ENV=production`. The seed code is not imported by the server, so production builds expose no credentials or seeding endpoint.
* The account is labelled "Development Admin (dev-only test account)". Re-running is idempotent; if the `.env` password changes, the hash is rotated and existing sessions are revoked.
* Demo venues are flagged `isDemo` and shown with a "Demo listing" badge; the seed refuses to overwrite a non-demo venue that shares a slug.
* CI generates a random throwaway password per run.
* Tests: `backend/tests/unit/seed-config.test.ts`, `backend/tests/integration/seed.test.ts`.
* **Vendor test account (2026-12-27):** the same rules for `SEED_VENDOR_EMAIL` / `SEED_VENDOR_PASSWORD`. It is optional (both or neither), must differ from the administrator's email, and is an ordinary verified user who owns one business — never an administrator. The seed refuses to take over an account that already belongs to someone else, never resets what the account changed, and its sample customer has no usable password (`backend/tests/integration/seed-vendor-account.test.ts`).

## 6b. My Event Workspace (implemented 2026-12-22)

* **Authorization on the server, per action.** Every workspace route runs `requireWorkspace(action)`: non-members and unknown ids get `404` (existence is not revealed), members without the permission `403`, writes to an archived workspace `409`. Service methods re-check finer rules (choosing a SELECTED item needs `plan:decide`; editors may change only the status of tasks assigned to them and create subtasks only under them; ideas: own vs `ideas:manage-any`; system records cannot be deleted). The UI hides what a role cannot do, but tests call the API directly (`workspace-*.test.ts`, E2E 403 on an editor's approval).
* **Owner authority.** Exactly one OWNER per workspace (partial unique index); invitations can never grant OWNER (CHECK); admins cannot invite admins, change roles or decide; only the owner approves suggestions, accepts price changes, links bookings and deletes the workspace.
* **No invented money or bookings.** Listing prices are computed by the server from published data; request schemas for listings have no price fields and are `strict`. Approvals never create bookings or payments; a booking can only be *linked* if it is the owner's own CONFIRMED booking of that venue. Receipts, invoices and contracts exist only as files a member uploads; booking confirmations and price-change notices are system records nobody can edit or delete.
* **Integrity.** Optimistic concurrency (`version`) on every editable row → `409 VERSION_CONFLICT`; price re-checks under a per-item advisory lock; suggestion decisions and invitation acceptance are atomic conditional updates (`updateMany … where status`), so double-approval or double-accept is impossible; `suggestion_events` and `workspace_activity` are append-only (trigger; only the actor FK may be nulled on account deletion).
* **Invitations.** 32-byte random tokens, stored only as SHA-256; shown once; 14-day expiry; revocable; ACCOUNT invitations can be accepted only by the account with that email, and only once that address is confirmed: until then the account is neither told about them nor shown them (`403 EMAIL_NOT_VERIFIED`; where no email is sent, the link the organiser hands over is the proof, and without it nothing is shown: EMAIL-OFF-04; WS-INV-03b). Otherwise whoever signs up with somebody else's address would see and take their invitations. Creating an ACCOUNT invitation answers the same whether or not the email has an account (no enumeration). Phone invitations send nothing: the inviter shares the link. Invitations are written to the audit log.
* **CSV.** Imports are size- and row-capped and parsed without evaluation; exports prefix cells that start with `= + - @`, tab or CR (formula injection).
* **Limits.** 100 workspaces per owner, 300 plan items, task/guest/idea caps, 50 open suggestions per author, 10 attachments per suggestion; uploads have their own rate limit (`UPLOAD_RATE_LIMIT_MAX`).

**Tests ✅:** `backend/tests/integration/workspaces.test.ts`, `workspace-plan.test.ts`, `workspace-collab.test.ts`, `workspace-organize.test.ts`, `shared/tests/workspace.test.ts`, `frontend/tests/e2e/workspace.spec.ts`. A mutation check (admin allowed to decide, price refresh disabled, non-atomic accept, archived writes allowed) made the corresponding tests fail.

## 6c. My Events planning context, immediate booking and supplier availability (2026-12-22)

- **Planning context** is no longer a cookie: workspace browsing lives under `/my-events/<id>/explore/...`, and the server loads the event through the API on every request (membership enforced by the API; foreign, unknown or archived events give 404). The `ep_plan` cookie and its redirect handler were removed. sessionStorage holds only same-site browse paths (the back trail) and scroll offsets. Nothing sensitive is stored there, and only same-origin paths are ever navigated to.
- **Customer cancellation** (`POST /bookings/venue/:id/cancel`, `/bookings/vendor/:id/cancel`) requires a session and CSRF. A booking is found only by id plus the signed-in customer (otherwise 404, so other customers' bookings are not revealed). Repeating a cancellation is idempotent. A booking that has already started is refused with 409 INVALID_STATE_TRANSITION. Every cancellation is audited (`booking.cancelled_by_customer`, `vendor_booking.cancelled_by_customer`) and runs in a transaction that releases the database-level slot.
- **Open-redirect guard:** the Explore route handler accepts only a UUID event id, a known category slug, or a `to=` that matches `^/(venues|vendors|explore)(/[a-z0-9-]+){0,2}(\?plan_item=<uuid>)?$`; anything else is 404 with no cookie. Stored "return to browsing" URLs must start with a single `/`. Unit tests PLN-03, PLN-05 and PLN-R-04 cover it.
- **Immediate booking:** sign-in, CSRF and an `Idempotency-Key` are required; the body is strict (no client price — `expectedTotalMinor` only detects a change). The server re-checks availability and re-prices inside the transaction under an advisory lock; double booking is impossible at the database (gist exclusion for venues; unique `(service_id, date, slot)` for vendors). Replays return the first result; a reused key with a different body is 422. Only the event owner can book into an event (admin 403, non-member 404). Concurrency tests: VEN-PER-04 and VND-BKG-05 (one winner).
- **Supplier availability** endpoints are organization-scoped (`venues:read` / `venues:write`), return 404 for other organizations' listings, refuse to block a booked date, and are audited.
- Vehicles cannot be booked by the hour: hourly packages/extras are refused by the API (400), not only hidden.

## 6d. Vendor website (2026-12-27)

- **One business never reaches another.** Every route is under `/organizations/:orgId`, checks membership and permission first (`requireOrgPermission`: strangers 404, members without the permission 403), and every query repeats the organization id. An id of another business inside one's own organization is 404 too, and a package id of theirs inside one's own option is refused (BUS-01a..c, VW-E2E-04). The `business` cookie only picks among the caller's own memberships.
- **What a vendor cannot set.** Bodies are strict and per category: status, verification, "featured", owner and facet tags of another category are refused (BUS-03h). Publishing, unpublishing and deleting are separate, audited actions; a platform suspension cannot be lifted by the owner (BUS-03f).
- **Money.** Staff do not see business figures (`finance:read`). A price change is audited with the old and new amount and never touches a confirmed booking (BUS-05a, BUS-05e).
- **Bookings and calendars** are looked up by id and business together: those of another business cannot be read, answered, cancelled or changed (BUS-01b, BUS-07f). Each of these checks was removed once on purpose, and the tests noticed every time (`tdd.md` §15).
- **Cancelling** needs `bookings:respond` and a reason, works once, and is refused after the booking has started (BUS-07c..e). Both actions of a request (confirm, decline) notify the customer in the same transaction.
- **Contact details** of a business go only to customers with a confirmed booking; on listings customers read just its name and "about" (BUS-02b).
- **Text is text.** Everything a vendor writes is rendered by React as plain text; `dangerouslySetInnerHTML` is banned by lint, and the strict CSP holds on every vendor page (VW-E2E-06). Website addresses must be `http(s)`.
- **Private answers** carry `Cache-Control: no-store`.
- **Records.** Every change writes an audit entry with who, which business and the request id (BUS-03l).

## 6e. Destinations and flights (2026-12-30)

- **Sample flights cannot reach customers.** The API refuses to start in production with `FLIGHT_PROVIDER=mock`, and flights are off there unless set (FLT-ENV-01). The database itself refuses a sample booking with a reference that could pass for a real one (FLT-API-13).
- **The server prices.** A client names an offer and nothing else; a price, a discount or an airline in the request is refused. The total the customer saw is only compared, and a difference books nothing (FLT-API-05, FLT-API-11).
- **Who may.** Anybody may see which airline there is and whether flights can be searched (FLT-API-01); offers and prices need a session. Saving and booking need the event's roles (FLT-API-06); a booking is found only by id and customer together, otherwise 404 (FLT-API-12).
- **Once.** An `Idempotency-Key` is required, a repeated key returns the same booking, and an advisory lock per event and offer decides between two windows (FLT-API-10, 10b).
- **No passenger data.** Only the number of passengers is asked for. Names and passports come with the real connection and need encryption and a time limit first (`ethiopian-airlines.md` §3).
- **Failures of the airline** are logged with the step, not with credentials, and answered with a plain 503.
- **A destination is data.** Country and city are bound parameters of at most 100 characters (DST-API-06).

## 6f. Invitations and answers (2027-01-01)

- **The key in the address is the permission.** A guest's key has 122 random bits, the shared link's 128. Wrong, removed, renewed and archived ones all answer the same 404 (RSVP-API-06, 11).
- **Keys are stored readable, on purpose.** Sessions and planners' invitations are stored as hashes; these are not, because the planner must be able to copy a guest's link again at any time. Whoever could read the database could answer for guests, and would already see the guest list. A key opens one invitation and one answer, never an account.
- **What a guest sees.** The invitation and their own answer. No guest list, counts, contact details, notes, budget or internal ids (RSVP-API-01, INV-E2E-01).
- **Who gets the links.** Owner and admins. Editors and viewers see the list without them (WS-GUEST-05).
- **What a guest can change.** Their answer, the number of people with them up to what the planner allows, and dietary needs if asked. A personal link cannot rename its guest (RSVP-API-04, 05). After the event nothing (RSVP-API-07).
- **Limits.** 60 answers per visitor in each window, besides the general limits (RSVP-API-09); at most 1,000 people per event can join through the shared link (RSVP-API-13). An answer must come from this site's own page.
- **Keys stay out of sight.** The log shows `[key]` instead (RSVP-API-10); invitation pages are `noindex`, answers `no-store`, and the preview that messaging apps show does not name the guest.
- **Contacts.** Only chosen people are sent, and only name, number and group. A contacts file is never uploaded.

## 7. Payments, webhooks, idempotency, ledger [PLANNED]

* Webhook endpoint uses raw body; verifies HMAC signature + timestamp tolerance (5 min); rejects unsigned/invalid with `400` and logs.
* `payment_webhook_events.provider_event_id` unique → duplicate deliveries are no-ops.
* Payment success is only trusted from verified webhook or server-side provider API lookup — never from a client redirect.
* Amount/currency compared against server record; mismatch → flag + no state change.
* Double-entry `ledger_entries` (append-only; DB trigger forbids UPDATE/DELETE; per-transaction sum = 0 CHECK via deferred constraint trigger).
* Refunds ≤ captured amount enforced in a transaction with row lock.

**Tests 🕓:** invalid signature rejected; replayed event ignored; amount mismatch flagged; ledger balances to zero; concurrent refunds cannot exceed capture.

## 8. File uploads [workspace attachments and listing photos IMPLEMENTED; media pipeline PLANNED]

**Implemented (workspace attachments, 2026-12-22):** `POST /api/v1/workspaces/:id/files` takes the raw body (JPEG, PNG, WebP, PDF; 5 MB), requires sign-in, CSRF and the `files:upload` permission, and has its own rate limit. The type is decided by **magic bytes**, not the declared type or name (an SVG or a renamed file → `422 FILE_REJECTED`); the file name is cleaned and used only as metadata; the bytes are stored in PostgreSQL with a SHA-256; per-workspace quotas (200 files, 200 MB). Files are served only to members, with `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cross-Origin-Resource-Policy: same-origin`, `Cache-Control: private`, and PDFs as attachments. **Not done:** no antivirus scan and no image re-encoding (EXIF/GPS metadata in uploaded photos is kept) — required before storing files for public display or moving to object storage.

**Implemented (listing photos, 2026-12-27):** `POST /api/v1/organizations/:orgId/photos` takes one raw JPEG, PNG or WebP up to 5 MB from a member with `venues:write`, with CSRF and the upload rate limit. The content must match the declared type by magic bytes; no file name is accepted or stored; the id is a server-made UUID; bytes are stored in PostgreSQL with a SHA-256; a business has room for 400 photos or 600 MB, and unused ones are cleared first. A listing can show only its own business's uploads, never a link (BUS-04a..d). `GET /api/v1/photos/:id` is public and answers with `nosniff`, `Content-Security-Policy: default-src 'none'` and an immutable cache, so a file cannot run as anything else.

* The vendor website re-encodes every photo in the browser, which removes EXIF and GPS data. **The API itself does not**: a photo sent to it directly keeps its metadata, and there is no antivirus scan. Both belong to the media pipeline below.
* A photo's address cannot be guessed, but it is not protected: a photo on a draft can be opened by anyone who has the address.

**Planned (marketplace media):**

* Presigned PUT to a **quarantine** bucket with content-length-range and content-type conditions; max sizes: image 15 MB, video 500 MB, document 20 MB.
* Server-generated object keys (UUID); original filename stored as sanitized metadata only.
* Scan job: magic-byte MIME sniffing (must match declared type and allow-list), ClamAV scan, image re-encode (strips EXIF/GPS and polyglots), derivatives generation.
* Only promoted, clean objects are readable; private media served via short-lived signed URLs after an authorization check.

**Tests 🕓:** disallowed MIME rejected; mismatched magic bytes rejected; oversize rejected; EICAR test file quarantined; another tenant cannot obtain a signed URL.

## 9. Database security, encryption, backups, secrets, dependencies

| Control | Status |
|---|---|
| App DB role is non-superuser with only DML on app schema (migrations run with a separate role in production) | ✅ rehearsed 2026-12-30; SQL in `deployment.md` §3; to be done on the real database |
| TLS to DB in production: `sslmode=verify-full` (`require` lets the migrations connect but not the API) | ✅ rehearsed 2026-12-30; to be set on the real server (`deployment.md` §4) |
| Encryption at rest (managed volume/disk encryption); column encryption for future MFA secrets | 🕓 |
| Statement timeout on pool connections (`DATABASE_STATEMENT_TIMEOUT_MS`) | ✅ |
| Backups: daily full + WAL/PITR, encrypted, restore drill monthly | 🕓 ops |
| Secrets only via environment / secret manager; `.env` git-ignored; env validated; `SESSION_SECRET`-class values ≥ 32 chars | ✅ |
| Dependency scanning: `npm audit` in CI (gate at `high`), lockfile committed; Dependabot/Renovate recommended | ✅ (CI step) |
| Load-test credentials: `backend/tests/load/*.js` read `LOAD_USER_PASSWORD` / `SEED_ADMIN_*` from the environment only (the hard-coded k6 password was removed). The load environment (`npm run load:env`) refuses `NODE_ENV=production`, only resets a database whose name ends in `_load`, and raises rate limits for its own API process only | ✅ |
| **Two holes in the Prisma CLI's own packages, closed 2026-12-29:** `effect` ≤ 3.22.0 (GHSA-7589-6fvf-x4pw) and `mysql2` ≤ 3.24.6 (GHSA-f763-mv98-7rv9), 4 × high in `npm audit`. Neither was in running code: only the `prisma` command loads them. The root `package.json` now overrides them with 3.22.6 and 3.27.0. npm applies such overrides only when `prisma` is also a development dependency of the root, which is why it is listed there; without it earlier attempts had no effect. Prisma 8 would not have helped, its CLI asks for the same `effect` version. `npm audit` reports 0, and CI fails from `high` on (was `critical`). When Prisma is updated, check whether the overrides are still needed. | ✅ |
| Test-DB safety guard: test setup refuses any database whose name does not end in `_test`/`_e2e` | ✅ |

## 10. Privacy, logging, audit, monitoring, incident response

* Logs: pino JSON with `redact` for `authorization`, `cookie`, `set-cookie`, `password`, `token`, `csrfToken`, `newPassword`. ✅ (SEC-LOG-01 test)
* No request bodies logged. IPs logged for security events only.
* Audit log (append-only table) for: register, login success/failure, logout, password reset, email verify, org create, admin access. ✅ for implemented events.
* Data subject rights (export/delete) and retention schedule (audit 1 year, sessions purged 30 days after expiry) 🕓.
* Monitoring: request latency/error metrics, auth failure spikes, 5xx alerts 🕓 (see `performance.md`).
* Incident response: severity matrix, on-call, containment (revoke all sessions via `UPDATE sessions SET revoked_at=now()`), credential rotation, user notification within legal deadlines, post-mortem. Runbook 🕓.

## 11. Resource exhaustion & DoS

| Vector | Control | Status |
|---|---|---|
| Large bodies | 100 kb limit | ✅ |
| Expensive hashing | Password max 128; auth rate limit | ✅ |
| Slowloris | `headersTimeout`, `requestTimeout` | ✅ |
| Unbounded queries | Pagination cap 100; statement timeout | ✅ |
| Connection exhaustion | Bounded pg pool (`DATABASE_POOL_MAX`), connection timeout; exhaustion → `503` (not 500) | ✅ |
| Search abuse | location ≤ 100 chars, `LIKE` metacharacters escaped, parameterized SQL, text and place indexes (DB-IDX-01 checks that they exist), keyset pagination, rate limits ✅; cached facets 🕓 | ✅ / 🕓 |
| Vendor photo storage | 400 photos / 600 MB per business, 5 MB each, unused photos cleared first, upload rate limit; public photo reads have a limit of their own | ✅ |
| Workspace abuse | per-owner/per-workspace caps (workspaces, items, tasks, guests, ideas, files, open suggestions), CSV row/size caps, upload rate limit | ✅ |
| Floor plan JSON bombs | element count and document size caps | 🕓 |
| Edge protection | CDN/WAF rate rules | 🕓 ops |

---

## 12. Security verification checklist (per feature, mandatory)

Before a feature is complete:
- [ ] Unauthenticated, wrong-role, and cross-tenant tests exist and pass.
- [ ] Invalid input/boundary tests exist (types, lengths, enums, unknown fields).
- [ ] Unsafe routes require CSRF + JSON content type.
- [ ] Mutations write audit entries where business-relevant.
- [ ] No new raw SQL without review; no secrets in logs.
- [ ] Concurrency/duplicate-submission tests where state transitions or money are involved.
