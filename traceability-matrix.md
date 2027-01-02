# Traceability Matrix

Maps every requirement to its tests. Status reflects the **last actual test run** (see README "Verification results").

Legend: ✅ passing · ❌ failing · 🕓 pending (`it.todo`, feature not built) · ⛔ blocked (environment/infrastructure missing)

Paths: `S` = `shared/tests/`, `BU` = `backend/tests/unit/`, `BI` = `backend/tests/integration/`, `BS` = `backend/tests/specs/`, `FU` = `frontend/tests/unit/`, `FE` = `frontend/tests/e2e/`, `BL` = `backend/tests/load/`.

## 1. Foundation (implemented)

| ID | Requirement | Tests | Status |
|---|---|---|---|
| FND-ENV-01 | Backend env validated at startup; invalid/missing values fail fast with readable error; production forces secure cookies | `BU/env.test.ts` | ✅ |
| FND-ERR-01 | Central error handler: `AppError` → code/status; validation → 400 with paths; malformed JSON → 400; payload too large → 413; unknown → 500 without internals; unique-violation → 409 | `BU/error-handler.test.ts`, `BI/errors.test.ts` | ✅ |
| FND-ERR-02 | Database unreachable (Prisma P1001, or P2010 from raw queries with adapter kind `DatabaseNotReachable`/`ConnectionClosed`/`SocketTimeout`/`TooManyConnections`) → 503 `SERVICE_UNAVAILABLE`, logged as an error, no internals; misconfiguration stays 500. Regression for the 2026-12-21 `/venues` outage | `BU/error-handler.test.ts`, `BI/database-outage.test.ts` | ✅ |
| FND-VAL-01 | Requests validated with shared Zod schemas; unknown fields rejected | `S/schemas.test.ts`, `BI/auth.test.ts` | ✅ |
| FND-LOG-01 | Every response has `X-Request-Id`; valid inbound ids propagated, invalid ones replaced; sensitive fields redacted in logs | `BU/request-id.test.ts`, `BU/logger.test.ts` | ✅ |
| FND-HLT-01 | `GET /health/live` → 200 without DB access | `BI/health.test.ts` | ✅ |
| FND-HLT-02 | `GET /health/ready` → 200 when DB reachable, 503 when not | `BI/health.test.ts` | ✅ |
| FND-DB-01 | Migrations apply to an empty isolated database; expected tables exist; test setup refuses non-test DBs | `backend/tests/helpers/global-setup.ts`, `BI/database.test.ts`, `BU/db-guard.test.ts` | ✅ |
| FND-CT-01 | Shared contracts: error codes, envelopes, API prefix | `S/contracts.test.ts` | ✅ |
| FND-FE-01 | Frontend home renders and shows API readiness via the proxy (signed-out landing; signed-in users go to `/venues`) | `FU/HealthStatus.test.tsx`, `FE/foundation.spec.ts` | ✅ |
| FND-FE-02 | API client: JSON, CSRF header on unsafe methods, typed error parsing, response contract validation | `FU/api-client.test.ts` | ✅ |

## 2. Authentication & authorization (implemented)

| ID | Requirement | Tests | Status |
|---|---|---|---|
| AUTH-01 | Register: validates input, hashes password, sends verification email, identical 202 for existing email, concurrent duplicate registrations create one user | `BI/auth.test.ts`, `FU/RegisterForm.test.tsx` | ✅ |
| EMAIL-OFF | Without email: a new customer is signed in and books at once, no page promises a mail, invitations work by link only, no address counts as confirmed, production refuses the log | `BI/email-off.test.ts` 01–04, `BU/env.test.ts` 05, `FU/RegisterForm.test.tsx` 06, `FU/AccountPanel.test.tsx` 07, `FU/forgot-password-page.test.tsx` 08, `FE/auth.spec.ts` AUTH-E2E, AUTH-E2E-02 | ✅ |
| RESET-LINK | A reset link made by the operator works once, for a day, signs out every device and is audited | `BI/email-off.test.ts` RESET-LINK-01, 02 | ✅ |
| AUTH-02 | Login: session + CSRF cookies, generic failure, lockout, suspended users rejected | `BI/auth.test.ts`, `FU/LoginForm.test.tsx` | ✅ |
| AUTH-03 | Logout revokes session and clears cookies (CSRF required) | `BI/auth.test.ts` | ✅ |
| AUTH-04 | `GET /auth/me` returns current user; 401 without valid session; expired/idle/revoked rejected | `BI/auth.test.ts`, `BI/session.test.ts`, `FU/AccountPanel.test.tsx` | ✅ |
| AUTH-05 | Email verification token single-use, expiring | `BI/auth-tokens.test.ts` | ✅ |
| AUTH-06 | Forgot/reset password: no enumeration, single-use expiring token, revokes all sessions | `BI/auth-tokens.test.ts` | ✅ |
| AUTH-07 | Resend verification for logged-in unverified user | `BI/auth-tokens.test.ts` | ✅ |
| AUTH-E2E | Register → login (lands on `/venues`) → account → logout in a real browser | `FE/auth.spec.ts` | ✅ |
| AUTHZ-01 | Role → permission matrix | `S/permissions.test.ts` | ✅ |
| AUTHZ-02 | `requireAuth`, `requirePlatformRole`, `requireOrgPermission` | `BI/organizations.test.ts`, `BI/admin.test.ts` | ✅ |
| ORG-01 | Create organization (verified email, CSRF), creator becomes OWNER, audited | `BI/organizations.test.ts` | ✅ |
| ORG-02 | List caller's organizations (cursor pagination, tenant isolated) | `BI/organizations.test.ts` | ✅ |
| ORG-03 | Get organization: member 200, non-member 404 | `BI/organizations.test.ts` | ✅ |
| ORG-04 | List members: OWNER/MANAGER 200, STAFF 403, non-member 404 | `BI/organizations.test.ts` | ✅ |
| ADM-01 | Admin audit-log listing: ADMIN 200, USER 403, paginated | `BI/admin.test.ts` | ✅ |
| DOM-TR-01 | Half-open time ranges: validation, overlap, adjacency, duration | `S/time-range.test.ts` | ✅ |
| DOM-MON-01 | Integer minor-unit money: add/subtract/multiply/allocate, currency mismatch, overflow guard | `S/money.test.ts` | ✅ |

## 3. Security controls

| ID | Control | Tests | Status |
|---|---|---|---|
| SEC-AUTH-01..11 | See `security.md` §1 | `BI/auth.test.ts`, `BI/auth-tokens.test.ts`, `BI/session.test.ts`, `BU/password.test.ts`, `BU/crypto.test.ts` | ✅ |
| SEC-AUTHZ-01..07 | See `security.md` §2 | `BI/organizations.test.ts`, `BI/admin.test.ts`, `S/permissions.test.ts`, `S/schemas.test.ts` | ✅ |
| SEC-INJ-01..02 | SQL meta-characters, prototype pollution | `BI/security.test.ts` | ✅ |
| SEC-CSRF-01..04 | CSRF token, origin, content type | `BI/security.test.ts` | ✅ |
| SEC-API-01..06 | Limits, malformed JSON, rate limit, pagination cap, 404, no leaks | `BI/security.test.ts`, `BI/errors.test.ts`, `BI/rate-limit.test.ts` | ✅ |
| SEC-HDR-01..03 | API headers, cookie flags, CORS | `BI/security.test.ts`, `BU/cookies.test.ts` | ✅ |
| SEC-HDR-04 | Frontend CSP nonce + security headers; production `style-src-attr 'none'` (relaxation removed) | `FE/foundation.spec.ts`, `FU/form-and-csp.test.ts` | ✅ |
| SEC-CSP-E2E | No style attributes in server HTML or hydrated DOM, and no CSP violations across 7 pages | `FE/phase1.spec.ts` (SEC-CSP-E2E), `FU/Autoplay.test.tsx` (Picture) | ✅ |
| SEC-IMG-01 | Image optimizer limited to `/venues/**`, no query string, quality 75 | `next.config.ts`; covered by SEC-CSP-E2E page loads | ✅ (config) |
| SEC-DEP-01 | No known holes in dependencies, development tools included (`effect` and `mysql2` in the Prisma CLI overridden with fixed versions) | `npm audit`, CI gate at `high` | ✅ 0 found, 2026-12-29 — security.md §9 |
| SEC-LOG-01 | Log redaction | `BU/logger.test.ts` | ✅ |
| SEC-UPL-* | File upload controls | `BS/uploads.todo.test.ts` | 🕓 |
| SEC-PAY-* | Webhook signature, replay, ledger | `BS/payments.todo.test.ts` | 🕓 |
| SEC-BKG-01 | Client prices rejected (strict schemas); server recomputes price and availability; drift → 409 `PRICE_CHANGED` | `BI/booking-requests.test.ts`, `BI/venues.test.ts`, `S/phase1-contracts.test.ts` | ✅ |
| SEC-BKG-02 | Double booking impossible: GiST exclusion constraint on confirmed booking blocks (incl. buffers); concurrent confirmations → exactly one wins | `BI/booking-requests.test.ts` (BKG-09/10, 20-way race), `BI/database.test.ts`, `BL/booking-contention.k6.js` (50-way) | ✅ |
| SEC-ERR-503 | Pool / transaction timeouts (`P2028`, pg-pool) → 503, not 500 | `BU/error-handler.test.ts` | ✅ |
| SEC-BKG-03 | IDOR: requests accepted only via the venue's own organization; customers see only their own requests/bookings/events | `BI/booking-requests.test.ts` | ✅ |
| SEC-BKG-04 | Idempotent booking submission (`Idempotency-Key` + request hash) | `BI/booking-requests.test.ts` (BKG-02/03) | ✅ |
| SEC-REDIR-01 | Post-login `next` redirect restricted to same-site paths (no open redirect) | `FU/presentational.test.tsx`, `FU/LoginForm.test.tsx` | ✅ |
| SEC-SEED-01 | Dev test account: credentials only from `.env`, argon2id-hashed, refuses `NODE_ENV=production`, rejects placeholders, repeatable, never overwrites non-demo data | `BU/seed-config.test.ts`, `BI/seed.test.ts` | ✅ |
| SEC-BKG-05 | Expiring holds, cancellation/refunds | `BS/bookings.todo.test.ts` | 🕓 |

## 4. Performance

| ID | Requirement | Tests | Status |
|---|---|---|---|
| PERF-01 | Liveness p95 < 20 ms @ 50 VUs | `BL/health.k6.js`, `BU/health-router.test.ts` | ✅ p95 13.81 ms, ready 16.54 ms, 0 errors (2026-12-29) — performance.md §10.3 |
| PERF-02 | Login p95 < 400 ms @ 20 RPS, me p95 < 150 ms | `BL/auth.k6.js` (`-e RATE=20`) | ✅ login p95 164 ms at 20 sign-ins a second, me 3.9 ms, 0 dropped (2026-12-29) |
| PERF-03 | Stress / spike / soak profiles | `BL/stress.k6.js` | ✅ stress (1.9 M req, 0 failed, no 5xx); ✅ spike (no 5xx except 503; 1 of 688,791 failed, cause undetermined); ✅ soak 2026-12-29: 2 h, 213,295 requests, 0 failed, p95 26 ms, memory level (performance.md §10.3) |
| PERF-04 | Session `last_used_at` throttled writes | `BI/session.test.ts` | ✅ |
| PERF-05 | Pagination limit capped at 100 | `S/schemas.test.ts`, `BI/security.test.ts` | ✅ |
| PERF-08 | Pages count their own rows only, whatever everybody else has: My Events, overview, suggestions, ideas, venue search and page, a business's listings | `BI/query-cost.test.ts` PERF-COUNT-01..03 | ✅ |
| PERF-09 | A signed-in request looks up who is asking in one query; an event reads itself once, the chosen options only, and a note once | `BI/query-cost.test.ts` PERF-AUTH-01, PERF-PLAN-01..03 | ✅ |
| DB-IDX-01/02 | The hand-written search indexes exist, and the next generated migration would not drop anything | `BI/database.test.ts` | ✅ |
| DB-IDX-03 | Both search indexes hold every column the filters read | `BI/database.test.ts` | ✅ |
| PERF-06 | 50 concurrent confirmations on one slot: exactly 1 succeeds; accept p95 < 500 ms; too late is refused without queueing | `BL/booking-contention.k6.js`, `BI/booking-requests.test.ts` (20-way, already booked) | ✅ 7 of 7 runs, p95 265–421 ms (was 615 ms) |
| PERF-07 | Search p95 < 300 ms with 100k venues; availability < 100 ms; detail/quote < 150 ms | `BL/search.k6.js`, `BI/venues.test.ts` (SRCH-05 keyset, SRCH-11 same answers) | ✅ at 100 req/s: search p95 11 ms, availability 8 ms, detail 9 ms, quote 8 ms (search was 366 ms at 15 req/s) |

## 5. Phase 1 — login, venue marketplace & scheduling (implemented)

| ID | Requirement | Tests | Status |
|---|---|---|---|
| AUTH-UI-01 | Password visibility toggle (accessible, keeps value) | `FU/PasswordField.test.tsx`, `FU/LoginForm.test.tsx` | ✅ |
| AUTH-UI-02/03 | Forgot-password (neutral confirmation) and reset-password (token from URL fragment, stripped; confirmation match) | `FU/PasswordResetForms.test.tsx` | ✅ |
| AUTH-UI-04 | Login → marketplace; safe `next` return path; logout from header | `FU/LoginForm.test.tsx`, `FU/presentational.test.tsx`, `FE/auth.spec.ts` | ✅ |
| THEME-01..03 | Classic / Dark / Light modes, chosen by icon (names for screen readers and as tooltips); the page fades over at once, without a reload; persisted (cookie + localStorage); server-rendered (no flash) | `FU/theme-and-format.test.ts`, `FU/ThemeSwitcher.test.tsx`, `FE/phase1.spec.ts` (THEME-E2E) | ✅ |
| MKT-01 | Marketplace: cinematic hero, search (location/date/event type/guests), categories, featured + recommended | `FE/phase1.spec.ts` (MKT-E2E), `FU/presentational.test.tsx` | ✅ |
| MKT-02 | 3D layered carousel of linked venue cards, without arrows, numbers or indicators | `FU/VenueCarousel.test.tsx`, `FE/phase1.spec.ts` | ✅ |
| MKT-02a | Featured carousel glides endlessly at one card a second, with no visible reset; holds on hover, press-and-hold, keyboard focus and off-screen, then resumes; drag or swipe browses both ways; only a click or tap opens a venue; still under reduced motion | `FU/VenueCarousel.test.tsx`, `FE/phase1.spec.ts` (MKT-02a) | ✅ |
| MKT-02b | Other auto-moving sections: hero slideshows (venues, home, auth), venue photo gallery crossfade; each has a pause control except the `/venues` header (product decision) | `FU/Autoplay.test.tsx` | ✅ |
| UI-NAV-01 | Responsive header: menu at 1040 px and below, scrolls on short screens, closes on Escape / outside click / navigation; current page marked | `FU/Autoplay.test.tsx` (SiteNav), `FE/responsive.spec.ts` (NAV-E2E) | ✅ |
| UI-RESP-01 | Every page fits 320–1440 px: no sideways scroll, cut-off or clipped text, overlapping controls or touch targets under 24 px; also Explore, vendors, and an event with choices on all its pages (2026-12-29); all nine categories, flights, making an event, invitations, suggestions and notifications (2026-12-31) | `FE/responsive.spec.ts` (RESP-E2E) | ✅ |
| MKT-03 | Venue cards: real photo, category, location, capacity, price, rating, demo label | `FU/presentational.test.tsx` | ✅ |
| VEN-08 | Only PUBLISHED venues listed; drafts/unknown → 404 | `BI/venues.test.ts` | ✅ |
| VEN-DET-01 | Venue detail: gallery, location, pricing rules, fees, capacity by arrangement, spaces/dimensions, facilities, accessibility, parking, reviews, opening hours, booking conditions | `BI/venues.test.ts`, `FU/presentational.test.tsx` (gallery, reveal), `FE/phase1.spec.ts` | ✅ |
| SRCH-09 | Filter by location (city/region/country/name, case-insensitive), category, event type, guests | `BI/venues.test.ts` | ✅ |
| SRCH-10 | Date filter excludes venues closed on that weekday | `BI/venues.test.ts` | ✅ |
| SRCH-11 | The fast location search answers exactly like checking every venue: every combination of place, name, category, guests, event type and date, page by page | `BI/venues.test.ts` | ✅ |
| SRCH-12/13 | A venue’s open weekdays follow its opening hours however they are changed, also by two people at once; no search looks through opening hours | `BI/venues.test.ts` | ✅ |
| UI-GLASS-01 | The frosted bars and cards are frosted in the built stylesheets, not only in development | `FE/foundation.spec.ts` | ✅ |
| UI-GLASS-02 | The search panel over the hero photo of the venues page is frosted, not just see-through: stripes behind it blur away | `FE/foundation.spec.ts` | ✅ |
| WS-E2E-06 | A message about an event shows at the foot of the screen wherever the page is scrolled to, and what lies under it can be scrolled clear | `FE/workspace.spec.ts` | ✅ |
| SRCH-05/06 | Cursor pagination (limit ≤ 50); SQL/LIKE metacharacters treated as data (location ≤ 100 chars) | `BI/venues.test.ts` | ✅ |
| AVL-01..07 | Opening hours in venue time zone (incl. past midnight, DST gaps rejected), half-open ranges, slot alignment, min/max duration, lead time/horizon, buffers | `S/availability.test.ts`, `S/zoned-time.test.ts`, `S/time-range.test.ts`, `BI/venues.test.ts` | ✅ |
| AVL-08 | Availability checks and quotes are advisory (create nothing, lock nothing) | `BI/venues.test.ts` | ✅ |
| AVL-09 | Day availability: opening windows + busy blocks without customer details | `BI/venues.test.ts` | ✅ (month view 🕓) |
| PRC-01..06 | Server-side quote: base rate × duration, time-band rules (highest wins), fixed/percent fees, tax, deposit; integer minor units, half-even rounding | `S/pricing.test.ts`, `S/phase1-contracts.test.ts`, `BI/venues.test.ts` | ✅ |
| PRC-08 | Client-supplied price fields rejected | `BI/venues.test.ts`, `BI/booking-requests.test.ts` | ✅ |
| SCH-UI | Scheduler: own date/start/end in venue slot steps, server quote breakdown, conditions acknowledgement, idempotent submit, drift/unavailable handling, sign-in/verify gating | `FU/BookingPanel.test.tsx`, `FE/phase1.spec.ts` (BKG-E2E) | ✅ |
| SEL-01..05 | Maybe / My Choices: save, move (single row), idempotent (also concurrently), never reserves, own-only | `BI/selections.test.ts`, `FU/SelectionButtons.test.tsx` | ✅ |
| BKG-01..05 | Booking request PENDING with server quote snapshot; Idempotency-Key replay/422; request ≠ booking; own-only; withdraw | `BI/booking-requests.test.ts`, `FU/RequestActions.test.tsx` | ✅ |
| BKG-07/08 | Venue org accept/decline: STAFF read-only, outsiders 404, CAS PENDING→ACCEPTED, non-PENDING/past → 409 | `BI/booking-requests.test.ts`, `FU/RequestActions.test.tsx` | ✅ |
| BKG-09/10/11/13 | Overlap prevention: 6 concurrent confirmations → 1 wins, 5 × 409 `SLOT_UNAVAILABLE` and rolled back; buffers respected; back-to-back allowed | `BI/booking-requests.test.ts` | ✅ |
| BKG-12 / EVT-01 | Confirmation creates booking + event workspace (venue/date/time populated) atomically; one workspace per booking | `BI/booking-requests.test.ts`, `FE/phase1.spec.ts` | ✅ |
| EVT-04 | Events and bookings private to their owner (404) | `BI/booking-requests.test.ts` | ✅ |
| STATE-01 | Separate states shown: Maybe, My Choices, Booking requested (not secured), Confirmed (secured) | `FE/phase1.spec.ts` (BKG-E2E) | ✅ |
| EVT-INT-01 | Planning modules reported honestly as `NOT_AVAILABLE_YET` (integration point, nothing faked) | `BI/booking-requests.test.ts`, `FE/phase1.spec.ts` | ✅ |
| SEED-01 | Repeatable demo seed: 10 venues (real photos, `isDemo`), dev-only admin OWNER of the demo org | `BI/seed.test.ts` | ✅ |

## 5a. Vendor marketplace — Explore (implemented, demo listings)

Public discovery of vendors in nine categories next to the (unchanged) venue marketplace. Vendor self-service, quote requests and bookings are not built yet (§6, VND-01/02/04..10).

| ID | Requirement | Tests | Status |
|---|---|---|---|
| EXP-CAT-01/02 | Nine vendor categories with URL slugs and category-specific filters; unknown filters rejected per category | `S/vendor-marketplace.test.ts` | ✅ |
| EXP-SRCH-01/02 | Search query validation: category, location, date, guests/passengers, `key:value` tags (max 10), sort, cursor, limit | `S/vendor-marketplace.test.ts` | ✅ |
| EXP-PRC-01..06 | Package pricing per unit (event, person, hour, day, item, item × day, trip, room × night), quantity bounds refused not clamped, extras, starting price | `S/vendor-marketplace.test.ts` | ✅ |
| EXP-AVL-01 | Date status in the vendor's time zone: past, notice period, working days, booked dates | `S/vendor-marketplace.test.ts` | ✅ |
| EXP-DET-01 | Vendor detail contract (services, packages, extras, specs, reviews, availability) | `S/vendor-marketplace.test.ts` | ✅ |
| EXP-DET-02, EXP-OPT-01/02 | Option contract (slug format, gallery, capacity > 0, features, own booked dates); option nouns per category; option calendar = vendor calendar + option dates | `S/vendor-marketplace.test.ts` | ✅ |
| EXP-API-03b, 06, 06b | Date search keeps a vendor while one option is free; detail returns option slug/subtitle/capacity/features/ordered gallery/own dates; DB refuses duplicate or malformed option slugs and zero capacity | `BI/vendors.test.ts` | ✅ |
| SEED-VND-01b | Every rental vehicle is its own option: ≥ 2 credited real photos, model, seats, luggage, features; varied seat counts | `BI/seed-vendors.test.ts` | ✅ |
| EXP-OPT-LIB/CARD/CMP/PROF/PAGE/SHOW | Option helpers and comparison table; option cards; vendor profile (vendor first, options + comparison; single option shown directly); option page (gallery, facts, prices for that option only, own availability, other options); showcase links to options; `showIntro` | `FU/vendor-options.test.tsx` | ✅ |
| EXP-API-01..09 (VND-03) | `GET /vendors` filters (category, location/service area, guests, tags, date availability incl. lead time, working days, blackouts), sorting and keyset pagination; only published vendors; `GET /vendors/:slug` 404s; `GET /vendors/categories` | `BI/vendors.test.ts` | ✅ |
| SEED-VND-01..03 | 27 demo vendors seeded idempotently, flagged `isDemo`, never verified, real non-demo vendors never overwritten | `BI/seed-vendors.test.ts` | ✅ |
| EXP-SSR | Server-side vendor API access validated against shared contracts; 404 → not found | `FU/server-api-vendors.test.ts` | ✅ |
| EXP-FMT/HUB/CARD/FLT/SHOW | Price wording per unit, Explore hub (venues first), vendor cards (photo, verification, demo label, starting price, rating, coverage), GET filter form, category showcases | `FU/vendor-marketplace.test.tsx` | ✅ |
| EXP-PKG | Package selector: services, tiers/vehicles/packages/items/rooms, quantity steppers within limits, extras with quantities, included vs costs extra, itemised estimate, demo-price note | `FU/vendor-marketplace.test.tsx` | ✅ |
| EXP-AVL | Availability checker: answer for any date, next open dates | `FU/vendor-marketplace.test.tsx` | ✅ |
| EXP-CAR | Vendor 3D carousel behaves exactly like the venue carousel (the venue carousel's own tests, run against it) | `FU/ShowcaseCarousel.test.tsx` | ✅ |
| EXP-E2E | Hub → categories, every photo loads, filters (desktop and touch), catering tiers + extras, rentals per item × day, availability, carousel drag vs click, car vendor → compare vehicles → vehicle page (gallery, seats, prices, own calendar), single-option vendor, phone layout, strict CSP | `FE/explore.spec.ts` | ✅ |

## 5b. My Event Workspace — customer planning (implemented 2026-12-22)

One workspace per event, inside one shell (`/my-events/[id]/…`: Overview, Planning Studio, Schedule, Budget, Tasks, Ideas, Guests, People & suggestions, My Records). Legend: `S/` shared, `BI/` backend integration, `FU/` frontend unit, `FE/` Playwright, `L/` k6.

| ID | Requirement | Tests | Status |
|---|---|---|---|
| WS-CAT-01..03 | Event types (10 since 2026-12-29, incl. Custom), location kinds (Home, Office, Venue, Other, Not decided — no Destination), plan categories = Places & Venues + the nine vendor categories (WS-CAT-04, task ideas per event type, became CHK-REC-02, §5h) | `S/workspace.test.ts` | ✅ |
| WS-ROLE-01..06 | Role matrix: Owner decides; Admin helps (tasks, guests, records, invitations, saved alternatives) but cannot choose, approve or accept prices; Editor contributes ideas/suggestions and works on assigned tasks; Viewer reads; who may grant which role | `S/workspace.test.ts`, `BI/workspace-collab.test.ts`, `BI/workspace-plan.test.ts` | ✅ |
| WS-BUD-01..05 | Budget summary: listed, extras, custom, booked per currency (never summed across currencies); awaiting and unavailable never counted; saved alternatives kept separate; remaining/over | `S/workspace.test.ts`, `BI/workspace-plan.test.ts` | ✅ |
| WS-PROG-01 | Planning progress (date, place, services, budget, guests, tasks) | `S/workspace.test.ts` | ✅ |
| WS-GST-01..05 | CSV parsing/import (aliases, line errors, 2,000-row cap), formula-injection-safe export | `S/workspace.test.ts`, `BI/workspace-organize.test.ts` | ✅ |
| WS-SCH-01..06 | Request schemas: only name + type required; strict bodies; no client prices; date/time order; https-only links; marketplace-only image paths | `S/workspace.test.ts` | ✅ |
| WS-CRUD-01..11 | Create (optional details), list cards, open, edit with version, duplicate (booked → awaiting, RSVPs reset), archive (read-only, 409 on writes) / restore, delete, isolation (non-members get 404), per-owner cap | `BI/workspaces.test.ts` | ✅ |
| WS-OVR-01 | Dashboard in one request: progress, chosen items, totals, upcoming, due tasks, pending suggestions, role-specific next steps | `BI/workspaces.test.ts` | ✅ |
| WS-PLAN-01..11 | Exact vendor option + package + extras priced by the server from the listing; client prices refused; awaiting without a package; venues priced by the venue quote once scheduled; custom items identified; multiple chosen; role limits; undoable remove; replace; concurrent edits (one wins); import of saved venues, within the 300-item cap | `BI/workspace-plan.test.ts` | ✅ |
| WS-PRICE-06 | Opening the plan reads it once while nothing changed; a change is in the very same answer on every page | `BI/workspace-plan.test.ts` | ✅ |
| WS-PRICE-01..05 | Listing price change → kept snapshot + pending price + record + owner notification (deduplicated); explicit acceptance; unavailable listings flagged, never silently replaced; agreed booking prices preserved; cancelled booking → awaiting | `BI/workspace-plan.test.ts` | ✅ |
| WS-INV-03b | An invitation to an email address reaches only an account that has confirmed that address | `BI/workspace-collab.test.ts`, `FU/workspace-boards.test.tsx` | ✅ |
| WS-INV-01..06 | Invitations by account email, phone (link only, no SMS) or open link; hashed single-use tokens, 14-day expiry, atomic accept, no account-existence oracle; role grants limited; owner cannot leave; removal | `BI/workspace-collab.test.ts` | ✅ |
| WS-SUG-01..07 | Suggestions with server-computed subject and exact listed price; comments; revise/withdraw by author; owner-only decisions (Approve, Decline, Request changes); approval applies the proposal in the same transaction exactly as proposed (an ADD_ITEM lands saved or chosen as shown to the owner), re-checks the price (PRICE_CHANGED), never books or pays; append-only history | `BI/workspace-collab.test.ts` | ✅ |
| WS-SUG-08..10 | Every proposal kind (remove, choose, budget, idea, schedule entry, task) is described from server data and applied exactly on approval; proposals must reference this workspace's items/ideas/files; approval re-checks they still exist (409, nothing changes); revise after "changes requested" returns to Pending; only the author revises; withdraw is final; stale versions 409 | `BI/workspace-paths.test.ts` | ✅ |
| WS-PLAN-12..14 | Another package re-prices from the listing; custom items edit their own title/amount; listing details are read-only; an unavailable listing cannot be chosen or re-configured but can go back to saved (owner told once, record filed); replace/accept-price guards; restoring a live item is a no-op | `BI/workspace-paths.test.ts` | ✅ |
| WS-CRUD-12..13, WS-OVR-02 | End date not before start date; dates can be cleared. Duplicate keeps links inside the copy (subtask → copied parent, idea → copied collection, schedule → copied item). Dashboard per role: helpers get helper steps and only their own tasks; owners are prompted about waiting suggestions and listing changes (≤ 4 steps) | `BI/workspace-paths.test.ts` | ✅ |
| WS-CT-01..02 | Every workspace/invitation/notification route builder keeps hostile ids inside one encoded path segment; exact mounted paths; no two endpoints collide; small helpers (vendor category guard, unread query, over-long guest names) | `S/workspace-routes.test.ts` | ✅ |
| WS-NOT-01..03 | Notifications for invitations, suggestions, comments, decisions, assignments, deadlines (lazy sweep, deduplicated), price changes; preferences mute kinds; read / read all | `BI/workspace-collab.test.ts` | ✅ |
| WS-SCHED-01..02, WS-TASK-01..03, WS-IDEA-01..03, WS-GUEST-01..03, WS-FILE-01..03, WS-REC-01, WS-ACT-01 | Multi-day schedule with places and reminders; subtasks, assignment, editor works only on own tasks (suggested tasks are the checklist now, §5h); moodboard (marketplace photos, uploads, https links, notes, collections, status); guests (groups, RSVP, plus-ones, dietary, import/export); uploads (magic-byte sniffing, 5 MB, quotas, private, safe headers); manual vs system records; activity history | `BI/workspace-organize.test.ts` | ✅ |
| WS-FMT-01..07 | Amount parsing in integer minor units, “Awaiting confirmation” never a number, saved/chosen/booked labels, dates and countdowns, category slugs, nine sections in one shell, proposal wording | `FU/workspace-format.test.ts` | ✅ |
| WS-UI-01..18 (15, 16 and 19a–d on tasks became CHK-UI-02..11, §5h) | Wizard (only type + name required; five locations; Other place needs no name); item card permissions (owner chooses + undo, editor suggests, viewer read-only, admin cannot accept prices); itemised prices; failed save reported; suggestion decisions owner-only; Add to my event from vendor options (signed out → sign in; exact configuration, never a price; editor suggests; invalid config blocked); shell navigation and identity | `FU/workspace-ui.test.tsx` | ✅ |
| WS-UI-20..48, WS-API-01/02 | Details form; compare table; custom items (and editor suggestions); venue date/hours; notes; venue picker; import saved venues; booking link/unlink; budget suggestion; schedule timeline/calendar/add/undo/suggest; guests add/RSVP/import/read-only; moodboard upload/link/collections/permissions; invitations (phone → link, no SMS), roles, leave, accept; suggestions inbox; records (system not deletable, receipt upload); notifications + preferences; client error copy and raw upload | `FU/workspace-boards.test.tsx` | ✅ |
| SSR-WS-01..04 | Server-side section reads validated against contracts; unknown → null; other people’s workspaces → 404; signed out → sign in | `FU/server-api-workspace.test.ts` | ✅ |
| WS-E2E-01..03 | Owner: marketplace option → chosen with exact listed price and extras → studio → budget total; venue awaiting never counted; one shell navigation; phone layout without overflow. Collaborator: invitation link → sign in → accept → suggest from marketplace → API refuses the editor’s approval (403) → owner approves → saved, not booked. Browsing needs no workspace; foreign workspace 404 | `FE/workspace.spec.ts` | see README results |
| WS-PERF | Dashboard, plan (with price re-check), budget and note saves under concurrent planners | `L/workspace.k6.js` | see performance.md §10.1 |

## 5c. My Events — unified Explore and planning (implemented 2026-12-22)

| ID | Requirement | Tests | Status |
|---|---|---|---|
| §1 one marketplace | Explore in an event reuses the marketplace pages; ten categories in order | `FU/planning.test.tsx` PLN-01, PLN-02, PLN-08; `FU/explore-route.test.ts` PLN-R-01..02; `FE/workspace.spec.ts` WS-E2E-01 | ✅ |
| §2 back navigation | Return to the listing with category, search, filters and scroll; back to categories, My Planning, My Events; category switching | `FU/planning.test.tsx` PLN-05, PLN-09, PLN-10; `FU/workspace-ui.test.tsx` WS-UI-14a/b; `FE/workspace.spec.ts` WS-E2E-01 | ✅ |
| §2 safety | Planning route accepts only same-site marketplace targets; no cookie on refusal | `FU/planning.test.tsx` PLN-03; `FU/explore-route.test.ts` PLN-R-04 | ✅ |
| §3 My Choices / Maybe | Separate lists; move between them; remove; only My Choices counted | `FU/workspace-ui.test.tsx` WS-UI-03, WS-UI-08; `S/workspace.test.ts`; `BI/workspace-plan.test.ts`; `FE/workspace.spec.ts` WS-E2E-01 | ✅ |
| §4 My Planning | Real photo, name, supplier, location, details, booking label, listing link through the planning context | `BI/instant-bookings.test.ts` VEN-PER-08; `BI/vendor-bookings.test.ts` VND-BKG-07; `FU/workspace-boards.test.tsx` WS-UI-27; `FE/workspace.spec.ts` WS-E2E-01 | ✅ |
| §5 total | Exact listed prices, per item and per currency; unknown prices separate and never counted; optional budget | `S/workspace.test.ts` WS-BUD-*; `BI/workspace-plan.test.ts`; `FE/workspace.spec.ts` WS-E2E-01 | ✅ |
| §6 periods | Venues M/L/D/Full Day; Food M/L/D/Full Package; transport whole days (never hourly); others simple | `S/booking-periods.test.ts` BKP-01..13; `BI/instant-bookings.test.ts` VEN-PER-01; `BI/vendor-bookings.test.ts` VND-BKG-01..04; `FU/BookingPanel.test.tsx` BKP-UI-01; `FU/planning.test.tsx` VND-UI-01, VND-UI-04; `FU/vendor-options.test.tsx`; `BI/seed-vendors.test.ts` SEED-VND-02 (no hourly "from" price) | ✅ |
| §7 availability | Supplier-managed periods and blocked dates; per-vehicle availability | `BI/instant-bookings.test.ts` VEN-PER-10; `BI/vendor-bookings.test.ts` VND-BKG-02, VND-BKG-08; `FU/planning.test.tsx` SUP-UI-01..03; `FE/phase1.spec.ts` BKG-E2E | ✅ |
| §7 immediate booking | Confirmed at once; added to My Choices; availability updates; confirmation shown | `BI/instant-bookings.test.ts` VEN-PER-02, VEN-PER-08; `BI/vendor-bookings.test.ts` VND-BKG-01, VND-BKG-07; `FU/BookingPanel.test.tsx` BKP-UI-02..03; `FU/planning.test.tsx` VND-UI-03; `FE/phase1.spec.ts`, `FE/workspace.spec.ts` | ✅ |
| §7 double booking | Server recheck; concurrent customers → one winner; Full Day vs part-of-day; idempotent replay | `BI/instant-bookings.test.ts` VEN-PER-03..06; `BI/vendor-bookings.test.ts` VND-BKG-04..05; `FU/BookingPanel.test.tsx` BKP-UI-04; `FU/planning.test.tsx` VND-UI-05; `FE/phase1.spec.ts` BKG-E2E | ✅ |
| §8 no "Demo" | No "Demo" wording on customer pages | `FU/presentational.test.tsx`, `FU/vendor-marketplace.test.tsx`, `FU/vendor-options.test.tsx`; `BI/seed-vendors.test.ts` SEED-VND-02; `FE/explore.spec.ts`, `FE/phase1.spec.ts` | ✅ |
| §9 data preservation | Additive migrations; re-seed keeps option ids, bookings, supplier periods and blocks | `BI/seed-vendors.test.ts` SEED-VND-04; `BI/database.test.ts` | ✅ |

## 5d. My Events — one complete, connected experience (2026-12-23/24)

Supersedes the §5c rows about the planning cookie, planning bar and redirect route (`explore-route.test.ts` was removed with the route).

| ID | Requirement | Tests | Status |
|---|---|---|---|
| §1 categories first | Ten photo cards when the event opens; listings open inside the event; links never leave `/my-events/<id>/` | `FU/workspace-boards.test.tsx` WS-UI-28; `FU/market-views.test.tsx` MKT-UI-01..07; `FE/workspace.spec.ts` WS-E2E-01 | ✅ |
| §2 My Planning | Real photos, suppliers, prices; My Choices / Maybe apart; add, move, remove in place; automatic total | `FU/workspace-ui.test.tsx` WS-UI-14a..c; `FE/workspace.spec.ts` WS-E2E-01 | ✅ |
| §3 back arrow | Small sticky icon; exact previous URL, filters and scroll; one tap to all categories | `FU/planning.test.tsx` PLN-01..10; `FE/workspace.spec.ts` WS-E2E-01 | ✅ |
| §4 calendar | Real day statuses before a date is chosen; unavailable days disabled; refreshed after booking, cancelling and conflicts | `BI/instant-bookings.test.ts` VEN-CAL-01; `FE/phase1.spec.ts` BKG-E2E; `FE/explore.spec.ts`; `FE/workspace.spec.ts` | ✅ |
| §4 cancellation | Owner only, CSRF, idempotent, audited, frees the slot, plan item back to its listed price | `BI/instant-bookings.test.ts` VEN-CAN-01..02; `BI/vendor-bookings.test.ts` VND-CAN-01; `FU/workspace-boards.test.tsx` WS-UI-27b/c; `FE/workspace.spec.ts` WS-E2E-01 | ✅ |
| §5 booking | Period cards for offered periods only; two-tap day range, one day minimum; summary before confirming | `FU/BookingPanel.test.tsx` BKP-UI-01..06; `FU/planning.test.tsx` VND-UI-01..07; `FE/explore.spec.ts` | ✅ |
| §7 simultaneous booking | One winner; the other is told and sees the period as taken | `BI/instant-bookings.test.ts` VEN-PER-03..06; `FE/workspace.spec.ts` WS-E2E-04 (two sessions of one account) | ✅ |

## 5e. One My Planning in the main navigation (2026-12-25/27)

Supersedes the My Planning rows of §5c and §5d: the plan pages moved from `/my-events/<id>/studio` to `/planning/<id>`; old addresses redirect.

| ID | Requirement | Tests | Status |
|---|---|---|---|
| §1 one destination | No My Planning tab or button inside an event; everything else unchanged | `FU/workspace-ui.test.tsx` WS-UI-17; `FU/workspace-format.test.ts` WS-FMT-06; `FU/planning.test.tsx` PLN-07; `FE/workspace.spec.ts` WS-E2E-01, WS-E2E-05 | ✅ |
| §2–4 real selections | Selections appear with photo, supplier, package, price and booking date | `FE/workspace.spec.ts` WS-E2E-01, WS-E2E-05; `BI/instant-bookings.test.ts` VEN-PER-08 | ✅ |
| §5–6 total | Only My Choices; recalculated on move, remove and undo; unconfirmed and unavailable called out | `BI/workspaces.test.ts` WS-CRUD-14; `S/workspace.test.ts` WS-BUD-*; `FE/workspace.spec.ts` WS-E2E-05 | ✅ |
| §7 several events | The address carries the event; switcher; right event opened; selections never mixed | `FU/my-planning.test.tsx` MYP-01..05; `BI/workspaces.test.ts` WS-CRUD-14; `FE/workspace.spec.ts` WS-E2E-05 | ✅ |
| preserved data | Venues, requests and bookings outside any event stay visible, apart and uncounted | `FU/my-planning.test.tsx` MYP-06..07; `FE/phase1.spec.ts` BKG-E2E | ✅ |
| stay signed in | A failed or rate-limited request shows "Try again", never the sign-in page; no preloading inside events | `FU/require-user.test.tsx` SES-UI-01..04; `FU/market-link.test.tsx` SES-UI-05..06 | ✅ |
| the connection breaks | A page whose loading is cut off, even before its frame arrives, ends on the site's own page in the customer's appearance; "Try again" recovers | `FU/global-error.test.tsx` SES-UI-07; `FE/foundation.spec.ts` SES-E2E-01 | ✅ Chromium, Firefox, WebKit |
| Firefox and Safari | Forms never try to run generated code, which the content policy forbids and Firefox reports as an error | `FU/client-setup.test.ts` SEC-CSP-05; `FE/vendor.spec.ts` VW-E2E-06 | ✅ |

## 5f. Vendor website and dashboard (2026-12-27)

Numbers follow the brief "Build the Luxury Vendor Website and Dashboard". Supersedes the `/manage` rows above: that address redirects to the vendor website.

| ID | Requirement | Tests | Status |
|---|---|---|---|
| §1 design and use | Its own frame on the same platform; five sections; cards that tilt for a mouse and rest for touch and reduced motion; strips that show where they go on; fits 12 widths from 320 to 1440 px on every vendor page | `FU/vendor-shell.test.tsx` VW-UI-01..08 (with 02b, 07b); `FE/responsive.spec.ts` "vendor website" (2) and "signed-out pages"; `FE/vendor.spec.ts` VW-E2E-05 (phone), 07 | ✅ |
| §2 accounts | Sign in, sign up, confirm email, name the business, sign out; protected pages | `FU/vendor-shell.test.tsx` VW-UI-04, 11..14; `FU/business-server.test.tsx` VW-SSR-01..04; `FU/LoginForm.test.tsx`, `RegisterForm.test.tsx`, `VerifyEmail.test.tsx`; `FE/vendor.spec.ts` VW-E2E-05 | ✅ |
| §2 session ends while working | The message offers sign-in in a new tab; what was entered stays | `FU/vendor-shell.test.tsx` VW-UI-18b; `FU/vendor-editor.test.tsx` VW-ED-18b; `FE/vendor.spec.ts` VW-E2E-08 | ✅ |
| §2 profile | Name, about, contact, website, cover; what customers see of it | `S/business.test.ts` BIZ-SH-07; `BI/business.test.ts` BUS-02a..b; `FU/vendor-shell.test.tsx` VW-UI-15..20; `FU/business-server.test.tsx` VW-SSR-06..07 | ✅ |
| §2, §8 only their own | 401 / 404 / 403 on every business route; foreign ids refused inside one's own business; staff read-only and without money; CSRF; not cached | `S/business.test.ts` BIZ-SH-14; `BI/business.test.ts` BUS-01a..d, 07f; `FE/vendor.spec.ts` VW-E2E-04 | ✅ |
| §2 test account | One ordinary vendor account from the environment, repeatable, never an administrator, never in production | `BI/seed-vendor-account.test.ts` (7); `BU/seed-config.test.ts` | ✅ |
| §3 dashboard | Active listings, bookings, upcoming, waiting; next bookings; activity; booked value per month as chart and table; honest when empty | `BI/business.test.ts` BUS-08a..c; `FU/vendor-shell.test.tsx` VW-UI-21, 24, 25; `FE/vendor.spec.ts` VW-E2E-03 | ✅ |
| §4 listings | Create, publish, edit, unpublish, delete; ten categories with their own fields; complete before publishing; customers see exactly what was written | `S/business.test.ts` BIZ-SH-04..06, 08..10; `BI/business.test.ts` BUS-03a..l; `FU/vendor-lib.test.ts`; `FU/vendor-editor.test.tsx` VW-ED-01..15, 20..22; `FE/vendor.spec.ts` VW-E2E-01, 05 | ✅ |
| §4 photos | Real photos only, checked by content; own uploads only; order, cover, descriptions; storage limit | `S/business.test.ts` BIZ-SH-12; `BI/business.test.ts` BUS-04a..d; `FU/vendor-editor.test.tsx` VW-ED-16..19; `FU/photo-route.test.ts` VW-PH-01..03; `FE/vendor.spec.ts` VW-E2E-01 | ✅ |
| §5 prices and packages | Own prices, packages, additional services, inclusions; pause an option; an amount that can be read two ways is refused | `S/business.test.ts` BIZ-SH-01..03, 11; `BI/business.test.ts` BUS-05c..d; `FU/vendor-lib.test.ts`; `FU/vendor-option-editor.test.tsx` VW-OP-01..11 | ✅ |
| §5 agreed prices stay | A new price, name or inclusion never changes a confirmed booking; plans ask first | `BI/business.test.ts` BUS-05a, 05b, 05e, 05f; `FE/vendor.spec.ts` VW-E2E-02 | ✅ |
| §6 availability | Dates of a listing or one vehicle, ranges, weekdays, periods, hours; booked dates protected; customers see it at once | `S/business.test.ts` BIZ-SH-13; `BI/business.test.ts` BUS-06a..e; `FU/vendor-calendar.test.tsx` SUP-UI-01..08; `FE/vendor.spec.ts` VW-E2E-02, 05; `FE/phase1.spec.ts` BKG-E2E | ✅ |
| §7 bookings | Five sections; details; confirm or decline a request, cancel with a reason; the customer is told | `BI/business.test.ts` BUS-07a..f; `BI/booking-requests.test.ts`; `FU/vendor-shell.test.tsx` VW-UI-22..23, BKG-UI; `FE/vendor.spec.ts` VW-E2E-02, 03 | ✅ |
| §8 one system | Same tables and accounts; additive migration; a new seed never undoes work done on the vendor website; strict CSP on every vendor page | `BI/database.test.ts`; `BI/seed-vendors.test.ts` SEED-VND-05; `BI/seed-vendor-account.test.ts`; `FE/vendor.spec.ts` VW-E2E-06; every earlier suite still passes | ✅ |

**Not covered by a test:** email delivery (messages are only written to the API log), load on the new endpoints (k6 was not rerun), and browsers other than Chromium.

## 5g. Vendor website and marketplace as one platform (2026-12-28)

Numbers follow the brief "Vendor Platform — Final Integration, Verification & Performance Phase".

| ID | Requirement | Tests | Status |
|---|---|---|---|
| §2 no email confirmation for vendors | Sign up, signed in, name the business, publish; no mail sent; no approval step | `BI/organizations.test.ts` VP-01; `FU/RegisterForm.test.tsx` VP-02; `FE/vendor.spec.ts` VW-E2E-05; `FE/marketplace.spec.ts` MKT-E2E-01 | ✅ |
| §3 published is visible at once | Every category and venues: private draft → live → edited → unpublished → live → deleted; right category only; own photo, words, packages, exact price | `BI/marketplace-sync.test.ts` SYNC-01..03; `FE/marketplace.spec.ts` MKT-E2E-01, 02 | ✅ |
| §3 without reloading | A page left open is brought up to date on coming back to it (tab, window, Back button); what was typed or chosen stays | `FU/navigation.test.tsx` LIVE-01..04; `FU/my-planning.test.tsx` MYP-05; `FU/vendor-calendar.test.tsx` SUP-UI-07b; `FE/marketplace.spec.ts` MKT-E2E-01, 02 | ✅ |
| §3 private stays private | Drafts and unpublished listings answer 404; an open page of one cannot book it | `BI/marketplace-sync.test.ts` SYNC-01, 04; `FE/vendor.spec.ts` VW-E2E-01, 04; `FE/marketplace.spec.ts` MKT-E2E-01 | ✅ |
| §5 prices | New price at once; a price changed while booking is refused and the new one shown; confirmed bookings keep theirs | `BI/marketplace-sync.test.ts` SYNC-02, 05; `FU/planning.test.tsx` VND-UI-05b; `FU/vendor-options.test.tsx`; `FE/marketplace.spec.ts` MKT-E2E-01 | ✅ |
| §5 availability | Bookings against closing a date, unpublishing or repricing at the same moment end in one order or the other; 20 customers for one car: one booking; a double press: one booking; the date filter leaves out what is booked | `BI/marketplace-sync.test.ts` SYNC-05a..e, 06, 07, 08, 08b; `backend/tests/load/vendor.k6.js` (40 at once) | ✅ |
| §6 complete journey | Vendor signs up to customer books, both sides agree; a request declined with a reason | `FE/marketplace.spec.ts` MKT-E2E-01, 03; `FE/vendor.spec.ts` VW-E2E-02, 03 | ✅ |
| §7 speed | Fewer and joined queries, two indexes, database connections that stay open, parallel page loading, no vendor loaded before it is opened, a line at the top while a page is on its way | `backend/tests/load/vendor.k6.js`; `FU/navigation.test.tsx` NAVP-01..04; `FU/business-server.test.tsx` VW-SSR-01..03; `FE/marketplace.spec.ts` MKT-E2E-04; `BI/database-pool.test.ts`; measurements in `performance.md` §10.2 | ✅ |
| no lost saves | A call that reaches the API just as it drops an idle connection still arrives; server-rendered pages keep sharing connections | `BU/http-server.test.ts` NET-01 | ✅ |
| §8 rate limiting | Each visitor has a limit of their own, also behind the web server; forged addresses and keys change nothing | `BI/rate-limit.test.ts` RATE-01..09; `BU/env.test.ts` RATE-10; `FU/visitor.test.ts` RATE-WEB-01..05; `FU/server-api.test.ts` RATE-WEB-06; crowd run in `performance.md` §10.2 | ✅ |
| deployment | A web server without the right key, or without the number of its proxies, is named once in the API's log | `BU/client-address.test.ts` RATE-11 | ✅ |
| deployment | A crash ends the API in failure, so that it is started again; being asked to stop does not | `BU/server-exit.test.ts` OPS-EXIT-01, 02 | ✅ |
| deployment | A fresh copy installs, migrates an empty database and serves sign-up, publishing and booking in production mode | rehearsal, by hand: `deployment.md` §10 | ✅ 2026-12-30 |
| §9 every visible control | Buttons, choices, fields and links on vendor and customer pages, desktop and phone, without console errors or failed requests | `FE/visible-controls.spec.ts` CTRL-E2E-01..03; `FU/workspace-ui.test.tsx` WS-UI-12, 12b | ✅ |

**Not covered by a test:** real email delivery, real iPhones and Macs (Safari's engine is, on Linux), more than one API instance (the limits are counted in memory).

## 5h. Event checklist (2026-12-29)

| ID | Requirement | Tests | Status |
|---|---|---|---|
| Recommended for the kind of event | Ten kinds, each with its own short list in order of importance; none for a venue when the place is known; graduation and engagement are kinds of their own; every recommendation leads to where it is arranged | `S/checklist.test.ts` CHK-REC-01..04; `BI/checklist.test.ts` CHK-API-01, 02; `FU/checklist.test.tsx` CHK-UI-01, 14; `FE/checklist.spec.ts` CHK-E2E-01, 02 | ✅ |
| Keep, remove, add | Removed with Undo, stays away, can be put back as it was; own items with a word and Enter | `BI/checklist.test.ts` CHK-API-03, 03b, 04; `FU/checklist.test.tsx` CHK-UI-05, 06; `FE/checklist.spec.ts` CHK-E2E-01 | ✅ |
| Ticks itself off | Booking, choosing, arranging elsewhere, guests, budget, schedule; only the right kind of supplier; opens again on Maybe, removal or a listing that is gone; a cancelled booking reads "not booked yet" | `S/checklist.test.ts` CHK-AUTO-01..05; `BI/checklist.test.ts` CHK-API-06..09, 07c, 07d, 17; `BI/workspace-plan.test.ts` WS-PRICE-06; `FU/checklist.test.tsx` CHK-UI-04; `FE/checklist.spec.ts` CHK-E2E-01..03 | ✅ |
| Ticked by hand | Shown at once, undone if it could not be saved; the customer's decision stays until something new is chosen, or what was chosen is booked | `S/checklist.test.ts` CHK-AUTO-06, 07; `BI/checklist.test.ts` CHK-API-07b, 10; `FU/checklist.test.tsx` CHK-UI-02, 03, 08; `FE/checklist.spec.ts` CHK-E2E-01 | ✅ |
| Summary: completed and left | At the end of the list; one line on Overview and My Planning | `S/checklist.test.ts` CHK-SUM-01, 02; `FU/checklist.test.tsx` CHK-UI-07, 13; `FE/checklist.spec.ts` CHK-E2E-01 | ✅ |
| Each event has its own | Nothing done in one event shows in, or is reachable through, another; copies start fresh, without what was removed | `BI/checklist.test.ts` CHK-API-05, 14, 14b; `FE/checklist.spec.ts` CHK-E2E-02 | ✅ |
| Fits what was there | Another kind of event (nothing a person put there is ever taken away), events and suggested tasks from before, archived events, roles, progress, "Coming up" and reminders | `BI/checklist.test.ts` CHK-API-11, 11b, 12, 13, 15, 16; `BI/database.test.ts` DB-MIG-01; `FU/checklist.test.tsx` CHK-UI-09..12; `FE/checklist.spec.ts` CHK-E2E-04 | ✅ |
| Several people, several tabs | Details saved while something else changed: only what was edited is sent, a tick or booking meanwhile stays, the same field changed by a teammate is said first, typed text is never lost; an event deleted while My Events loads | `FU/checklist.test.tsx` CHK-UI-15..19; `BI/workspace-paths.test.ts` WS-CRUD-15 | ✅ |
| Phone | No sideways scrolling at 320, 390 and 768 px, controls at least 40 px high, a list left open catches up; the bar of sections moves to the one that is open (2026-12-31) | `FE/checklist.spec.ts` CHK-E2E-03 | ✅ |
| Opens at once (2026-12-31) | From the sections, the overview and My Planning, for a new event with nothing in it and while the database keeps everybody waiting; a database that needs seconds to wake up is waited for instead of failing the page | `FE/checklist.spec.ts` CHK-E2E-05; `FU/checklist.test.tsx` CHK-UI-00; `BI/database-pool.test.ts` PERF-POOL-02; `BU/error-handler.test.ts` | ✅ |
| An arrow to the right place, a check icon (2026-12-31) | Every open recommendation has one small arrow to its category (or section) inside the event; the check icon says what pressing it does | `FU/checklist.test.tsx` CHK-UI-01b, 01c; `FE/checklist.spec.ts` CHK-E2E-06 | ✅ |

## 5i. Planning abroad: destinations and flights (2026-12-30)

| ID | Requirement | Tests | Status |
|---|---|---|---|
| Browse without a country | Without a destination every page asks and shows what it did before | `BI/destinations.test.ts` DST-API-01; `FU/destination.test.tsx` DST-UI; `FE/international.spec.ts` INT-E2E-01 | ✅ |
| Country, then city | Venues and all nine vendor categories; together with every other filter and page by page; the choice survives a change of category and works without JavaScript | `S/destinations.test.ts` DST-02; `BI/destinations.test.ts` DST-API-01..04, 06; `FU/destination.test.tsx` DST-LIB, DST-UI; `FE/international.spec.ts` INT-E2E-01 | ✅ |
| Prices of several currencies are not compared | Cheapest first within each currency, and the page says so | `BI/destinations.test.ts` DST-API-05b; `FU/destination.test.tsx` | ✅ |
| Vendors say where they work | Country from the list and a city are required for every listing; a known city is stored under one spelling | `S/destinations.test.ts` DST-01, DST-03; `BI/destinations.test.ts` DST-LIST-01 | ✅ |
| Country at the top of the cards | Venue cards, vendor cards, both 3D carousels | `FU/destination.test.tsx` DST-UI; `FE/international.spec.ts` INT-E2E-01, 03 | ✅ |
| One way into the marketplace | No "Venues" in the main navigation; Explore stays marked on venue and vendor pages | `FU/destination.test.tsx` NAV-UI | ✅ |
| Sample listings abroad | Italy, France, Norway, Iceland; development only, not featured | `BU/demo-international.test.ts`, `BI/seed-vendors.test.ts`, `BI/seed.test.ts` | ✅ |
| Search flights | From, to, dates, 1 to 9 passengers; ticket options with fare, discount, taxes, total; Ethiopian Airlines only | `S/flights.test.ts`; `BI/flights.test.ts` FLT-API-01..03; `FU/flights.test.tsx` FLT-UI-01..06; `FE/international.spec.ts` INT-E2E-02 | ✅ |
| The airline is found like a vendor, and is the only one | Own tile in the Explore grid and among an event's category cards, in the bar of categories, card first in Transportation made like every vendor's and counted with them, both showcases, page `/flights` laid out like a vendor's; a visitor signs in and comes back; the search is kept; listed on the live website too, where flights are off, without a search, a price or a promise; offers still need a session | `BI/flights.test.ts` FLT-API-01; `FU/market-views.test.tsx` MKT-UI-08..12; `FU/airline.test.tsx` AIR-UI-01..06; `FU/flights.test.tsx` FLT-UI-07; `FU/workspace-boards.test.tsx` WS-UI-28, 28b; `FU/destination.test.tsx` NAV-UI; `FE/international.spec.ts` INT-E2E-04 | ✅ |
| Categories and vendors are never blank | If a page's scripts are slow or missing, the tiles, the airline and the vendor cards can be seen all the same (2026-12-31) | `FU/presentational.test.tsx` VEN-UI Reveal; `FE/international.spec.ts` INT-E2E-05 | ✅ |
| Mock flights are never passed off as real | Labelled on offers, plan, budget, overview and totals; test numbers and references; refused in production; the database checks too | `BU/sample-flights.test.ts`; `BU/env.test.ts` FLT-ENV-01; `BI/flights.test.ts` FLT-API-04, 08, 13; `FU/flights.test.tsx` FLT-UI-07, 08, 11, 16, 18; `FU/event-totals.test.tsx` TOT-UI-01..04; `FE/international.spec.ts` INT-E2E-02 | ✅ |
| Part of the event | My Choices, Maybe, My Planning, budget, overview; a flight is not the wedding car; roles | `BI/flights.test.ts` FLT-API-04..07; `FU/flights.test.tsx` FLT-UI-10, 13..17; `FU/market-views.test.tsx` MKT-UI-08; `FU/event-totals.test.tsx` | ✅ |
| Booked once, at the price shown, can be cancelled | Retry, double press, two windows, changed price, cancellation before departure | `BI/flights.test.ts` FLT-API-08..12; `FU/flights.test.tsx` FLT-UI-12 | ✅ |
| Ready for the real airline | A stand-in for a real provider: price asked again, no answer, an order that must be taken back, no airline connected | `BI/flights.test.ts` FLT-API-14..17 | ✅ |
| Real flights, tickets, passenger details, payment | Needs an agreement and credentials: `ethiopian-airlines.md` | – | ⛔ |

## 5j. Invitations and answers on the Guests page (2027-01-01)

| ID | Requirement | Tests | Status |
|---|---|---|---|
| An invitation for the kind of event | Eleven kinds with 24 designs, each with a picture, lettering, words and a seal of its own; custom events recognised by their name; anniversary is an event type now; a long word in a title makes the title smaller instead of breaking | `S/invitation.test.ts` INV-CAT-01..06; `FU/invitation-card.test.tsx` INV-ART-01..05, INV-FIT-01; `BI/guest-invitation.test.ts` INV-API-01, 04, 05; `FE/invitation.spec.ts` INV-E2E-02 | ✅ |
| Opening it | Arrives sealed, with the guest's name and the initials of the event: an envelope or a pair of doors; opens at once for who asked for less movement | `FU/invitation-card.test.tsx` INV-OPEN-01..03 | ✅ |
| Any language, any screen | Titles in every script, in their own direction and a typeface that has the letters; the letter keeps its room on a tall tablet and a phone held sideways | `FU/invitation-card.test.tsx` INV-INT-01, 02, INV-ART-05, INV-FIT-01; `FE/responsive.spec.ts` RESP-E2E | ✅ |
| Editor | Design, words, picture, plus-ones, dietary needs; the event's own facts fill themselves in; live preview; a stale version is refused; roles | `S/invitation.test.ts` INV-TXT-01..05; `BI/guest-invitation.test.ts` INV-API-02, 03, 06..09; `FU/invitation-editor.test.tsx` INV-UI-01..08; `FE/invitation.spec.ts` INV-E2E-01 | ✅ |
| Guests from contacts | The phone's own permission, several at once, names and numbers checked, Family / Friends / Other by hand; a contacts file where the browser has no way in; only chosen people are sent; nobody twice | `S/contacts.test.ts`; `BI/workspace-organize.test.ts` WS-GUEST-04; `FU/contact-chooser.test.tsx` CON-UI-01..05; `FE/invitation.spec.ts` INV-E2E-01 (file) | ✅ |
| Contacts on a real Android phone | Chrome, https; only simulated here | – | ⛔ needs a phone |
| Public invitation and answer (GST-04..07) | Personal and shared link; Accept, Decline, Maybe; plus-one limit; changes until the event is over; private; limited; keys not in the log | `BI/rsvp.test.ts` RSVP-API-01..13; `FU/rsvp.test.tsx` RSVP-UI-01..10; `FE/invitation.spec.ts` INV-E2E-01, 02 | ✅ |
| Answers on the guest list | Coming, Not coming, Not sure, Awaiting response with counts; plus-ones and dietary needs; appears by itself on an open page; an edit never overwrites it | `BI/workspace-organize.test.ts` WS-GUEST-01, 05; `FU/guest-answers.test.tsx` GLIST-UI-01..08; `FE/invitation.spec.ts` INV-E2E-01 | ✅ |
| Every screen | Guests page with long names, the cover and the opened invitation at 12 widths | `FE/responsive.spec.ts` RESP-E2E | ✅ |

## 6. Planned business modules (🕓 — feature-specific specs exist as `it.todo`)

Requirement IDs implemented in Phase 1 were removed from these spec files; the remaining todos are still outstanding.

| Module | Requirement IDs | Spec file |
|---|---|---|
| Venue details beyond the vendor website: space dimensions, capacity per layout, controlled facility list, gallery per space, rich-text sanitizing (VEN-01, 02, 03, 09, 11, 12 done, §5f) | VEN-04..07, 10 | `BS/venues.todo.test.ts` |
| Advanced search (capacity ranges, facilities, geo radius, time-slot availability, price bands, query plans) | SRCH-01..04, 07, 08 | `BS/search.todo.test.ts` |
| Custom-opening exceptions, month calendar | AVL-02, AVL-09 (month) | `BS/availability.todo.test.ts` |
| Seasonal pricing priority, minimum spend, stored/expiring quotes, currency rules | PRC-03, 04, 07, 09, 10 | `BS/pricing.todo.test.ts` |
| Selections: unavailable flagging, per-user cap | SEL-06, 07 | `BS/selections.todo.test.ts` |
| Request expiry, 50-way concurrency at scale, checklist/outbox on confirm, cancellation & refunds | BKG-06, 09 (scale), 12 (checklist/outbox), 14..16 | `BS/bookings.todo.test.ts` |
| Booking-linked event workspace (Phase 1 `/events`) collaboration + automatic checklist — the customer planning workspace is §5b | EVT-02, 03, 05..10 | `BS/events.todo.test.ts` |
| Quote requests & quotations (VND-03 done, §5a; VND-01 done and VND-02 replaced, §5f) | VND-04..10 | `BS/vendors.todo.test.ts` |
| Payments, ledger, budgets, financial tracking | PAY-01..12, BUD-01..05 | `BS/payments.todo.test.ts` |
| Sending invitations in bulk, reminders, seating, larger guest imports; schedules shared with vendors (GST-04..07 done, GST-03 done with readable keys, §5j) | GST-01, 02, 08..10, SCH-01..04 | `BS/guests.todo.test.ts` |
| 2D/3D floor planning | FLP-01..08 | `BS/floor-plans.todo.test.ts` |
| Employees (invite, roles, removal) and dashboard speed under load (BIZ-06, 07 done, §5f) | BIZ-01..05, 08 | `BS/business.todo.test.ts` |
| Notifications & messaging | NTF-01..06, MSG-01..06 | `BS/communications.todo.test.ts` |
| Administration & moderation | ADM-02..07 | `BS/admin.todo.test.ts` |
| Media pipeline: object storage, virus scan, server-side re-encoding, signed URLs (UPL-02, 04, 08 done, §5b and §5f) | UPL-01, 03, 05..07 | `BS/uploads.todo.test.ts` |

Each `it.todo` title begins with its requirement ID so `grep -rn "BKG-03" backend/tests` locates it. When a module is built, its rows move into a section above with concrete test files and statuses.
