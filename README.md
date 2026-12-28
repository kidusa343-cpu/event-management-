# Event Platform

Customers plan an event in one place: they browse venues and vendors, choose, and book at the listed price. Vendors run their business on the same platform: listings, prices, availability and bookings.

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
| My Events — one connected experience | Ten category cards when the event opens, the marketplace rendered inside the event (`/my-events/<id>/explore/…`), a small sticky back arrow returning to the exact previous view, one My Planning in the main navigation (`/planning/<id>`) with an event switcher and automatic totals, availability calendars with real day statuses, period cards and day-range hire, customer cancellation, My Choices / Maybe, booking periods, immediate venue and vendor booking with database-level double-booking prevention | ✅ implemented and verified (2026-12-27) |
| Vendor website and dashboard | `/vendor`: sign-up and sign-in, business profile, dashboard, listings in ten categories with photos, packages and prices, a calendar per listing and per vehicle or room, bookings with confirm, decline and cancel. Published listings are the ones customers see and book | ✅ implemented and verified (2026-12-27) |
| Later | Real email delivery, payments and refunds, quotes, messaging, inviting staff, platform moderation, floor plans, a media pipeline with virus scan | 🕓 specified as `it.todo` in `backend/tests/specs/` |

The booking-linked page of a single event lists its later modules as **"Not available yet"**. They are not implemented, and nothing pretends otherwise.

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

Then edit `.env` and set the **development-only test accounts**: an administrator and a vendor.

```dotenv
SEED_ADMIN_EMAIL=dev-admin@event-platform.local
SEED_ADMIN_PASSWORD=<choose a unique passphrase, 12–128 characters>
SEED_VENDOR_EMAIL=dev-vendor@event-platform.local
SEED_VENDOR_PASSWORD=<choose another one>
```

* The passwords live **only** in `.env`, which is git-ignored, and are never hard-coded. The seed hashes them with argon2id before storing them and never prints them.
* The seed refuses to run with `NODE_ENV=production` and rejects placeholder-looking passwords.
* The vendor account is optional: remove both `SEED_VENDOR_` lines to leave it out.

## 3. Database

```bash
npm run db:up       # PostgreSQL 16 on 127.0.0.1:5433 (docker compose; restarts with Docker after a reboot)
npm run db:deploy   # apply migrations to the dev database
npm run db:seed     # dev-only accounts + demo venues and vendors + the vendor account's own business (repeatable)
```

`npm run db:seed` is idempotent. Re-run it after changing a password: the hash is rotated and the account's old sessions are revoked. It never undoes work done on the vendor website: the vendor account's business stays as it is, and so does every sample listing the administrator changed or deleted there (the command names them). Sample listings nobody touched are refreshed.

The seeded venues, vendors and bookings are **fictional**. Their photos are real (Unsplash License, self-hosted under `frontend/public/`), but their prices, reviews and availability are illustrative and have not been verified with anyone. The site does not label them, so they must never be seeded into production.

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
| http://localhost:3000/planning | My Planning: each event's choices, total and bookings |
| http://localhost:3000/vendor | For vendors: welcome, sign-up, sign-in |
| http://localhost:3000/vendor/dashboard | Vendor dashboard (vendor account: `SEED_VENDOR_EMAIL`, password from `.env`; the administrator manages the demo venues and vendors here) |
| http://localhost:4000/health/ready | API + database readiness |
| http://localhost:4000/api/v1/venues | Venue API |

If port 3000 is already in use, run the frontend on another port **and** add that origin to `CORS_ORIGINS` and `APP_BASE_URL` in `.env`. The API rejects unsafe requests from origins that are not allow-listed. For example:

```bash
npx next start --port 3200        # in frontend/, after `npx next build`
# .env: CORS_ORIGINS=http://localhost:3200,http://127.0.0.1:3200  APP_BASE_URL=http://localhost:3200
```

The frontend calls the API same-origin through a Next.js rewrite to `API_INTERNAL_URL` (default `http://127.0.0.1:4000`). The rewrite is resolved at **build** time.

Email delivery is not connected yet. In development, verification and password-reset links are written to the API log (`devLink`). A new vendor or customer has to open that link before they can create a business or book.

### Try the full flow

1. Sign in with the test account. You land on the marketplace.
2. Open a venue and choose a date (at least 7–14 days ahead, depending on the venue) and the number of guests. The venue's periods appear — **Morning, Lunch, Dinner, Full Day** — each with its hours and exact price, or why it is not available.
3. Pick a free period, review the price breakdown, tick the conditions box and click **Book now**. The booking is confirmed at once (no waiting for approval), appears under *Confirmed bookings* in **My planning**, and its event workspace is created.
4. Choose the same date again: that period (and Full Day) now shows *Already booked* — for every customer. The server refuses a second booking even if two people click at the same moment.
5. **Manage** (shown to people who run a business) opens the vendor website, where the venue sees the booking on its calendar and can close or reopen dates.

### Run a business (vendor website)

1. Sign in at `/vendor/login` with the vendor account, or create a new one at `/vendor/register`.
2. **Overview** shows active listings, bookings, what is coming up and what waits for an answer, with the latest activity and six months of booked value.
3. **Listings** → *Add a listing* → pick one of the ten categories. The form asks only what fits it. Five short parts (details, photos, prices, availability, terms), a checklist of what is still missing, and the card as customers will see it. *Publish* puts it on the marketplace at once.
4. Open a listing to change it. **Prices** holds its vehicles, menus, rooms or packages, each with its own price, inclusions and additional services. A new price counts for the next customer; confirmed bookings keep what was agreed.
5. **Availability** has a calendar for each listing and each vehicle or room. Choose one day, a range or a weekday, then make it unavailable or open it again. Booked days cannot be closed.
6. **Bookings** sorts them into new requests, upcoming, confirmed, completed and cancelled. Open one for the service, dates, price, inclusions and customer. Requests are confirmed or declined; bookings can be cancelled with a reason. The customer is told either way (in their notifications).

Most bookings are confirmed at once and never wait for an answer. Only a venue request for the customer's own hours does, and the current customer website no longer offers those; the seeded account has one to try.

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

`npm run test:e2e` reads `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`; in CI they are generated per run. The vendor account's password is made up for every run. The e2e API copies outgoing mail to a temporary file (`E2E_MAIL_FILE`), so a test can open a confirmation link. It uses ports 3100 (web) and 4100 (API). All tests share one address, so a test waits for the next minute when too little is left of the API's 300 requests per minute (`frontend/tests/e2e/test.ts`).

### Verification results (2026-12-28, this machine, after the vendor website)

| Check | Result |
|---|---|
| Lint | ✅ clean |
| Typecheck | ✅ clean (all workspaces) |
| Shared unit tests | ✅ 279 passed — coverage 99.6 % statements / 94.69 % branches / 99.18 % functions / 99.88 % lines |
| Backend unit + integration | ✅ 372 passed, 0 failed, 109 pending (`it.todo` for later phases) — coverage 93.17 % / 83.34 % / 95.67 % / 96.82 % |
| Frontend unit | ✅ 416 passed — coverage 90.53 % / 83.79 % / 86.98 % / 93.25 % |
| Playwright e2e (Chromium) | ✅ full suite 46 of 46 passed, twice in a row. Earlier runs the same day and the day before had 1 to 3 failures; causes and fixes are in `tdd.md` §15 |
| Production builds | ✅ shared, backend, frontend |
| Development database | ✅ migration `20261227140000_vendor_website` applied; all 1,038 earlier rows compared with a backup and unchanged |
| k6 load tests | not re-run for the vendor website; last results (2026-12-18 and 2026-12-22), including the targets that were missed, are in `performance.md` §10.1 |
| `npm audit` | ⚠ 4 high, all inside the Prisma CLI (dev tooling): `effect` via `@prisma/config`, and `mysql2` (MySQL only; this platform uses PostgreSQL and never loads it). Not in runtime code. Accepted and tracked in `security.md` §9; CI gates at `critical` |

## Repository layout

```
shared/     contracts (routes, error codes), Zod schemas, domain logic + tests
backend/    Express API, Prisma schema + migrations, seed, unit/integration/spec/load tests
frontend/   Next.js app, components, unit tests (Vitest + RTL), e2e (Playwright), public venue and vendor photos
```
