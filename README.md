# Event Platform

Discover venues, schedule your own date and hours, request a booking, and have the venue confirm it. A confirmed booking creates an event workspace.

* **Frontend:** Next.js 16 (App Router), React 19, TypeScript
* **Backend:** Node.js, Express 5, TypeScript, versioned REST API (`/api/v1`)
* **Database:** PostgreSQL 16 with Prisma 7
* **Shared:** contracts, Zod schemas and domain logic (time ranges, money, pricing, availability) in `shared/`

Architecture: [`design.md`](design.md) · Security: [`security.md`](security.md) · Performance: [`performance.md`](performance.md) · Testing: [`tdd.md`](tdd.md) · Requirements ↔ tests: [`traceability-matrix.md`](traceability-matrix.md)

## Status

| Phase | Scope | State |
|---|---|---|
| Foundation | Monorepo, env validation, errors, logging, health, sessions/CSRF, RBAC, organizations, audit log, test infrastructure | ✅ implemented and verified |
| Phase 1 | Login/registration UI, venue marketplace (3D carousel, search, categories), venue details, custom date/time scheduling, server pricing and availability, Maybe / My Choices, booking requests, venue confirmation with database-level overlap prevention, event workspace integration point, three appearance modes | ✅ implemented and verified |
| Explore (vendor marketplace) | `/explore` hub (venues first + 9 vendor categories), category pages with filters, 3D carousel and category showcases, vendor pages with packages, itemised estimates and availability; 27 fictional sample vendors with real photos and illustrative ETB prices (development seed only) | ✅ implemented and verified (2026-12-21) |
| My Events — one connected experience | Ten category cards when the event opens, the marketplace rendered inside the event (`/my-events/<id>/explore/…`), a small sticky back arrow returning to the exact previous view, one My Planning in the main navigation (`/planning/<id>`) with an event switcher and automatic totals, availability calendars with real day statuses, period cards and day-range hire, customer cancellation (2026-12-23). Earlier: , My Choices / Maybe, My Planning with real item details, automatic totals, booking periods, immediate venue and vendor booking with database-level double-booking prevention, supplier availability on /manage | ✅ implemented (2026-12-22) — see verification below |
| Later | Venue management UI for operators, holds/expiry, cancellations, payments, checklist and planning tools, vendors, guests, floor plans, messaging, uploads | 🕓 specified as `it.todo` in `backend/tests/specs/` |

The event workspace lists its planning modules as **"Not available yet"**. They are not implemented, and nothing pretends otherwise.

## Prerequisites

* Node.js 24 (`.nvmrc`) and npm 10+
* Docker with `docker compose` or `docker-compose` (for PostgreSQL)
* Optional: [k6](https://k6.io) for load tests

## 1. Install

```bash
npm install
```

## 2. Configure

```bash
cp .env.example .env
```

Then edit `.env` and set the **development-only test account**:

```dotenv
SEED_ADMIN_EMAIL=dev-admin@event-platform.local
SEED_ADMIN_PASSWORD=<choose a unique passphrase, 12–128 characters>
```

* The password lives **only** in `.env`, which is git-ignored, and is never hard-coded. The seed hashes it with argon2id before storing it and never prints it.
* The seed refuses to run with `NODE_ENV=production` and rejects placeholder-looking passwords.

## 3. Database

```bash
npm run db:up       # PostgreSQL 16 on 127.0.0.1:5433 (docker compose; restarts with Docker after a reboot)
npm run db:deploy   # apply migrations to the dev database
npm run db:seed     # dev-only admin + demo organization + 10 demo venues (repeatable)
```

`npm run db:seed` is idempotent. Re-run it after changing `SEED_ADMIN_PASSWORD`: the hash is rotated and the account's old sessions are revoked.

Demo venues are labelled **"Demo listing"** throughout the UI. Their photos are real (Unsplash License, self-hosted under `frontend/public/venues/`). Their pricing, reviews and availability are simulated and have not been verified with any venue.

The test databases (`event_platform_test`, `event_platform_e2e`) are created and migrated automatically by the test runners. The runners refuse to touch any database whose name does not end in `_test` or `_e2e`.

## 4. Run

```bash
npm run dev            # API + web together (builds shared first)
# or separately:
npm run build:shared
npm run dev:backend    # API on http://localhost:4000
npm run dev:frontend   # web on http://localhost:3000
```

| URL | What |
|---|---|
| http://localhost:3000 | Web app (landing; signed-in users go to `/venues`) |
| http://localhost:3000/venues | Venue marketplace |
| http://localhost:3000/login | Sign in (test account: `SEED_ADMIN_EMAIL`, password from `.env`) |
| http://localhost:3000/planning | Maybe · My Choices · Booking requested · Confirmed |
| http://localhost:3000/manage | Venue inbox (the test account owns the demo venues and can confirm requests) |
| http://localhost:4000/health/ready | API + database readiness |
| http://localhost:4000/api/v1/venues | Venue API |

If port 3000 is already in use, run the frontend on another port **and** add that origin to `CORS_ORIGINS` and `APP_BASE_URL` in `.env`. The API rejects unsafe requests from origins that are not allow-listed. For example:

```bash
npx next start --port 3200        # in frontend/, after `npx next build`
# .env: CORS_ORIGINS=http://localhost:3200,http://127.0.0.1:3200  APP_BASE_URL=http://localhost:3200
```

The frontend calls the API same-origin through a Next.js rewrite to `API_INTERNAL_URL` (default `http://127.0.0.1:4000`). The rewrite is resolved at **build** time.

Email delivery is not connected yet. In development, verification and password-reset links are written to the API log (`devLink`).

### Try the full flow

1. Sign in with the test account. You land on the marketplace.
2. Open a venue and choose a date (at least 7–14 days ahead, depending on the venue) and the number of guests. The venue's periods appear — **Morning, Lunch, Dinner, Full Day** — each with its hours and exact price, or why it is not available.
3. Pick a free period, review the price breakdown, tick the conditions box and click **Book now**. The booking is confirmed at once (no waiting for approval), appears under *Confirmed bookings* in **My planning**, and its event workspace is created.
4. Choose the same date again: that period (and Full Day) now shows *Already booked* — for every customer. The server refuses a second booking even if two people click at the same moment.
5. In **Manage**, the venue (or vendor) sees its bookings, chooses which periods it offers and its hours, and blocks or reopens dates.

### Plan an event (My events)

1. Signed in, open **My events** → **Start planning**. Pick the kind of event and a name; place, dates, guests and budget are optional.
2. The workspace opens on **Overview**. Every section — My Planning, Explore, Schedule, Budget, Tasks, Ideas, Guests, People & suggestions, My Records — sits in the same shell.
3. **Explore** opens the same marketplace, with a bar showing the event you are planning, the ten categories in order and ways back (to the category you were browsing, all categories, My Planning, My Events). Open an option, choose its package, quantities and extras, then **Add to My Choices** or **Add to Maybe**: you are taken back to the listing you were browsing, with its search, filters and scroll position, and a confirmation.
4. Book directly: venues by period (Morning / Lunch / Dinner / Full Day), catering by period (… / Full Package), vehicles, rentals and rooms by whole days (vehicles never by the hour), other services by date. Booking is confirmed at once, lands in My Choices with its date and period, and the supplier's availability updates.
5. **My Planning** shows My Choices and Maybe with each item's photo, name, supplier, location, what is included and its exact listed price; move items between the lists or remove them. Only My Choices count toward the total; unknown prices are shown separately and never counted. A budget limit is optional.
6. **People & suggestions** → *Invitation link*. A collaborator who joins as *Editor* can suggest; only the owner approves, and approving never books or pays.

### Explore vendors (no account needed)

Open **Explore** in the header. Pick a category (Venues still opens the unchanged venue marketplace), filter by location, date, guests or passengers and the category's own options, then open a vendor. The vendor's profile comes first; below it every option it offers — each vehicle, menu, package, room or equipment item — has its own card, and a table compares them side by side. Open an option for its photo gallery, details (for vehicles: model, passengers, luggage, features), prices and its own availability, then choose how to book it (hire type, tier, quantities, extras) and the estimate shows each line and what is included; then pick an available date (and period, or a range of days) and book it at once. A vendor with a single option shows it directly on the profile. All vendors are **fictional sample listings for development** (not labelled on the site, so they must never be seeded into production): the photos are real (vendor photos: Unsplash License; vehicle photos: Wikimedia Commons, CC BY / CC BY-SA / CC0, credited on each photo and in `frontend/public/vendors/CREDITS.md`), but the businesses, prices, reviews and availability are illustrative.

Switch **Classic / Dark / Light** in the header. The choice persists (cookie + localStorage) and is rendered by the server, so there is no flash on load.

## Tests and quality gates

```bash
npm run lint            # ESLint (incl. security bans: raw SQL helpers, child_process, dangerouslySetInnerHTML, .only)
npm run typecheck       # strict TypeScript, all workspaces
npm test                # unit + integration (isolated PostgreSQL *_test database)
npm run test:coverage   # same, with enforced coverage thresholds
npm run test:e2e        # Playwright: production build + API on the isolated *_e2e database (seeded)
npm run build           # shared + backend + frontend production builds
npm run verify          # lint + typecheck + coverage + build
npm run test:load       # k6 (needs k6 installed and a running API)
npm run load:env -w @event-platform/backend   # isolated *_load DB + load users + compiled API on :4300 (see performance.md §10)
```

`npm run test:e2e` reads `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`. In CI they are generated per run. It uses ports 3100 (web) and 4100 (API).

### Verification results (2026-12-22, this machine — after My Event Workspace)

| Check | Result |
|---|---|
| Lint | ✅ clean |
| Typecheck | ✅ clean (all workspaces) |
| Shared unit tests | ✅ 252 passed — coverage 99.62 % statements / 94.91 % branches / 98.89 % functions / 99.85 % lines |
| Backend unit + integration | ✅ 295 passed, 0 failed, 122 pending (`it.todo` for later phases) — coverage 92.67 % / 81.21 % / 96.21 % / 96.15 % |
| Frontend unit | ✅ 254 passed — coverage 88.3 % / 79.65 % / 84 % / 91.94 % |
| Playwright e2e | ✅ full suite 34 of 34 passed (marketplaces, booking, responsive, and the 3 workspace journeys) |
| Production builds | ✅ shared, backend, frontend |
| Venue marketplace unchanged | ✅ no venue page, venue component, carousel or stylesheet was edited. The shared files that changed are the header ("My events" link) and two vendor components ("Add to my event"); the venue E2E tests pass. The byte-level baseline from the previous run was no longer available, so this is based on file modification times, not hashes |
| k6 `workspace.k6.js` (20 planners) | 0 errors; ✅ budget p95 193 ms, ✅ items p95 202 ms; ❌ overview p95 317 ms (target 300); ❌ note save p95 361 ms (target 300) — see `performance.md` §10.1 |
| Earlier k6 results | not re-run; last results (2026-12-18) are in `performance.md` §10.1 |
| `npm audit` | ⚠ 4 high, all inside the Prisma CLI (dev tooling): `effect` via `@prisma/config`, and a new `mysql2` advisory (MySQL only; this platform uses PostgreSQL and never loads it). Not in runtime code. Accepted and tracked in `security.md` §9; CI gates at `critical` |

## Repository layout

```
shared/     contracts (routes, error codes), Zod schemas, domain logic + tests
backend/    Express API, Prisma schema + migrations, seed, unit/integration/spec/load tests
frontend/   Next.js app, components, unit tests (Vitest + RTL), e2e (Playwright), public venue and vendor photos
```
