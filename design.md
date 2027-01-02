# Event Platform — Architecture & Design

> Status legend used throughout this document:
> **[IMPLEMENTED]** exists in this repository and is covered by passing tests.
> **[PLANNED]** specified here; must be built test-first (see `tdd.md`) before it is considered done.
>
> The visual system (palettes, type, motion, components) is defined in §6.1c and implemented in `frontend/src/app/globals.css`.

---

## 1. Product scope

An event discovery, marketplace, booking and event-management platform.

| Domain | Capabilities |
|---|---|
| Venue marketplace | Discovery/search, listings, galleries, dimensions, capacity, facilities, accessibility |
| Availability & pricing | Custom date/time availability, blackout periods, dynamic pricing rules, server-side quotes |
| Booking | Booking requests, owner acceptance/decline, confirmation, cancellation & refund policy |
| Events | Event workspace created automatically on confirmation, automatic checklists, schedules |
| Selections | "My Choices" (shortlisted) and "Maybe" lists for venues and vendors |
| Vendor marketplace | Vendor/service listings, quotation requests, quotations, acceptance |
| Finance | Payments, deposits, refunds, budgets, ledger, financial tracking |
| Guests | Guest lists, invitations, RSVPs, seating assignments |
| Floor planning | 2D editor (primary) and 3D preview of room layouts |
| Business | Business dashboards, employees, role-based permissions |
| Communication | Notifications (in-app/email), messaging between customers and businesses |
| Administration | Platform moderation, user management, audit trail |

### 1.1 Customer journey

```
Login → Discover venues → Select date + start/end time → Check availability
      → Calculate price (server quote) → Submit booking request
      → Venue owner confirms → Booking CONFIRMED
      → Event workspace auto-created → Checklist generated
      → Select vendors (quotations) → Manage event (guests, schedule, seating, budget)
```

### 1.2 The three distinct venue states (non-negotiable)

A **saved venue**, a **booking request**, and a **confirmed booking** are separate entities with separate tables, lifecycles and permissions. They are never represented by a single status flag on one row.

| State | Entity | Holds inventory? | Created by | Notes |
|---|---|---|---|---|
| Saved | `Selection` (list = `MY_CHOICES` or `MAYBE`) | No | Customer | Pure bookmark; never blocks availability |
| Requested | `BookingRequest` | Optional short-lived `HOLD` reservation | Customer | `PENDING → ACCEPTED / DECLINED / EXPIRED / WITHDRAWN` |
| Confirmed | `Booking` | Yes — `CONFIRMED` reservation row | System, on acceptance (+ deposit if required) | `CONFIRMED → CANCELLED / COMPLETED` |

---

## 2. Technology stack

| Layer | Choice | Version line (pinned in package.json) | Status |
|---|---|---|---|
| Language | TypeScript, `strict` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes` | 5.9 | IMPLEMENTED |
| Monorepo | npm workspaces (`shared`, `backend`, `frontend`) | npm ≥ 10 | IMPLEMENTED |
| Frontend | Next.js (App Router) + React | Next 16, React 19 | IMPLEMENTED |
| Backend | Node.js + Express | Node ≥ 22.12, Express 5 | IMPLEMENTED |
| Database | PostgreSQL | 15+ (compose uses 16) | IMPLEMENTED |
| ORM / migrations | Prisma (driver adapter `@prisma/adapter-pg` over `pg` pool) | Prisma 7 | IMPLEMENTED |
| Validation / contracts | Zod schemas in `shared/` used by both tiers | Zod 4 | IMPLEMENTED |
| Logging | pino + pino-http, structured JSON, redaction | | IMPLEMENTED |
| Password hashing | argon2id | | IMPLEMENTED |
| Unit/integration tests | Vitest, Supertest, React Testing Library | Vitest 4 | IMPLEMENTED |
| E2E | Playwright | | IMPLEMENTED |
| Load tests | k6 scripts | | IMPLEMENTED (scripts); execution see README |
| Queue / jobs | pg-boss (PostgreSQL-backed) + transactional outbox | | PLANNED |
| Cache / shared rate-limit store | Redis | | PLANNED (required before running >1 API instance) |
| Object storage | S3-compatible private bucket, presigned URLs, ClamAV scan | | PLANNED |
| Payments | Provider adapter interface (card processor + local providers), signed webhooks | | PLANNED |
| Email | `Mailer` interface; dev = log/in-memory outbox; prod = SMTP/API provider | | IMPLEMENTED (interface + dev/test impls) |
| 2D/3D floor plan | Canvas-based 2D editor; 3D preview via WebGL (lazy-loaded) | | PLANNED |

---

## 3. Repository layout

```
.
├── design.md, security.md, performance.md, tdd.md, traceability-matrix.md, README.md
├── package.json              # workspaces + root scripts (dev, build, test, lint, typecheck, verify)
├── tsconfig.base.json        # shared strict compiler options
├── eslint.config.mjs         # flat config for all workspaces
├── docker-compose.yml        # PostgreSQL for development/test
├── .env.example
├── shared/                   # @event-platform/shared — consumed by backend and frontend
│   ├── src/contracts/        # API prefix, route table, error codes, response envelopes
│   ├── src/schemas/          # Zod request/response schemas (auth, organization, common, health)
│   ├── src/types/            # Types inferred from schemas (single source of truth)
│   ├── src/authz/            # Role → permission matrix (pure, shared for UI hints only)
│   ├── src/domain/           # Pure domain primitives: TimeRange, Money
│   └── tests/
├── backend/
│   ├── prisma/schema.prisma, prisma/migrations/, prisma.config.ts
│   ├── src/config/           # env validation (fail-fast)
│   ├── src/lib/              # logger, prisma factory, errors, crypto, password, http helpers
│   ├── src/middleware/       # request-id, security, csrf, auth, authorization, rate limit, errors
│   ├── src/modules/          # feature modules: health, auth, organizations, admin, audit
│   ├── src/app.ts            # createApp(deps) — pure composition, no listen()
│   ├── src/server.ts         # process bootstrap, graceful shutdown
│   └── tests/{unit,integration,specs,helpers,load}
└── frontend/
    ├── src/app/              # App Router pages
    ├── src/components/       # Client components (forms, status widgets)
    ├── src/lib/              # API client (contract-validated), cookie utils
    ├── src/proxy.ts          # Per-request CSP nonce
    ├── src/instrumentation-client.ts # Runs first in the browser: page-change signal; forms never try generated code (CSP)
    ├── src/app/global-error.tsx # The site's own page for when not even the frame could be loaded
    └── tests/{unit,e2e}
```

Feature modules follow the same internal shape: `*.routes.ts` (HTTP: parse/validate, call service, shape response), `*.service.ts` (business logic, transactions, authorization decisions that need data), and pure helpers that are unit tested without I/O.

---

## 4. Runtime architecture

```
Browser ──HTTPS──► Next.js (SSR + static)  ──rewrite /api/* ──► Express API ──pg pool──► PostgreSQL
                      │ CSP nonce (proxy.ts)                      │
                      │ security headers                          ├─► Mailer (dev: log)
                                                                  ├─► [PLANNED] pg-boss workers
                                                                  ├─► [PLANNED] Object storage
                                                                  └─► [PLANNED] Payment provider (webhooks in)
```

* **Same-origin API access.** The browser only talks to the Next.js origin. Next.js rewrites `/api/*` to the Express API (`API_INTERNAL_URL`, evaluated at build time). Session cookies are therefore first-party and `SameSite=Lax` is effective. The API still has an explicit CORS allowlist for direct clients.
* **Stateless API instances.** Sessions live in PostgreSQL; any instance can serve any request. (In-memory rate-limit counters are the one exception — see §10.)
* **Health.** `GET /health/live` (process up, no I/O) and `GET /health/ready` (DB ping with timeout). Also mounted under `/api/v1/health/*` so the frontend can reach them through the rewrite.

---

## 5. Data model

### 5.1 Implemented tables (migration `init`)

| Table | Purpose | Key constraints / indexes |
|---|---|---|
| `users` | Accounts | `email` unique (stored lower-cased; DB CHECK enforces lower-case), `platform_role` enum (`USER`,`ADMIN`), `status` enum (`ACTIVE`,`SUSPENDED`), lockout counters, `mfa_enabled` (MFA readiness) |
| `sessions` | Server-side sessions | `token_hash` unique (SHA-256 of opaque token), `csrf_token_hash`, absolute `expires_at`, `last_used_at` (idle timeout), `revoked_at`; index `(user_id)` |
| `user_tokens` | Email verification + password reset tokens | `token_hash` unique, `type` enum, `expires_at`, `consumed_at`; index `(user_id, type)` |
| `organizations` | Tenants (venue operators, vendors, planners) | `slug` unique, `kind` enum |
| `memberships` | User ↔ organization with role | unique `(organization_id, user_id)`, index `(user_id)`, `role` enum (`OWNER`,`MANAGER`,`STAFF`) |
| `audit_logs` | Append-only security/business audit trail | index `(organization_id, created_at)`, `(actor_user_id, created_at)`, `(action, created_at)` |

### 5.1a Implemented in Phase 1 (migration `venue_marketplace_booking`)

| Table | Purpose | Key constraints / indexes |
|---|---|---|
| `venues` | Published listings owned by a venue-operator organization; booking policy (slot step, min/max duration, lead time, horizon, buffers), base hourly rate, tax and deposit (basis points), IANA `timezone`, `currency`, `is_demo` | `slug` unique; CHECKs on amounts and `slot_step_minutes IN (15,30,60)`; indexes `(status, featured)`, `(status, category)`, `(status, city)`, location search index |
| `venue_images` | Ordered gallery (self-hosted photos + credit) | unique `(venue_id, position)` |
| `venue_spaces` | Rooms/areas with dimensions and capacity by arrangement (standing, banquet, theatre, classroom, cocktail) | — |
| `venue_pricing_rules` | Day-of-week time bands as basis points of the base rate | CHECK `0 ≤ start < end ≤ 1440`, rate > 0 |
| `venue_fees` | Fixed or percentage fees | CHECK: kind matches amount/basis-points column |
| `venue_opening_hours` | Weekly opening windows in local minutes (close ≤ 2880 allows past-midnight). A trigger keeps the open weekdays on `venues.open_days` (one bit each) for the search; never write that column | CHECK |
| `venue_blackouts` | Closed periods | CHECK `starts_at < ends_at` |
| `venue_reviews` | Reviews (`is_demo` for seeded ones) | CHECK rating 1..5 |
| `selections` | Maybe / My Choices — **never holds inventory** | unique `(user_id, venue_id)` |
| `booking_requests` | Customer request with immutable server quote snapshot (JSON); `PENDING → ACCEPTED/DECLINED/WITHDRAWN`; **does not hold inventory** | unique `(customer_id, idempotency_key)` + `request_hash` |
| `bookings` | Confirmed booking; `block_starts_at/ends_at` = period incl. buffers | unique `booking_request_id`; **`bookings_no_overlap` EXCLUDE USING gist (venue_id =, tstzrange(block) &&) WHERE status = 'CONFIRMED'** |
| `events` | Event workspace created on confirmation (venue/date/time populated) | unique `booking_id` |

Phase 1 books a **whole venue** (spaces describe capacity). Per-space reservations and holds remain in the plan below.

### 5.1b Vendor marketplace (migration `vendor_marketplace`)

| Table | Purpose | Key constraints / indexes |
|---|---|---|
| `vendors` | Published vendor listing owned by a `VENDOR` organization: category (9), status, verification (`UNVERIFIED/PENDING/VERIFIED`, granted only by the platform), `is_demo`, city/region/country, IANA `timezone`, `currency`, service areas, `key:value` facet tags, working days, lead time, denormalised starting price and rating | `slug` unique; CHECKs (lead time 0..365, working days ⊂ 0..6, capacity > 0); GIN on `tags`; trigram on `city` and `name`; `vendors_listing_order_idx (category, featured DESC, name, id) WHERE PUBLISHED` |
| `vendor_images` | Ordered gallery (self-hosted photos + credit) | cascade on vendor delete |
| `vendor_services` | An **option** the vendor offers (a vehicle, menu, package, room type, equipment item…): URL `slug`, name, `subtitle` (model/edition), description, pricing model (`GUEST_TIERS`, `VEHICLE_HIRE`, `PACKAGE_TIERS`, `ITEM_RENTAL`, `TIME_BASED`, `ROOM_NIGHTS`, `PER_PERSON`), `capacity` (seats/guests), `features`, specs (JSON, validated on read). Migration `vendor_options` | unique `(vendor_id, slug)`; CHECK slug format; CHECK capacity > 0 |
| `vendor_service_images` | The option's own ordered photo gallery (url, alt, credit), cover first | unique `(service_id, position)`; cascade |
| `vendor_service_blackouts` | Dates one option alone is taken (e.g. one vehicle out on another job) | unique `(service_id, date)`; cascade |
| `vendor_packages` | Priced options of a service: price (minor units) × unit (`PER_EVENT`, `PER_PERSON`, `PER_HOUR`, `PER_DAY`, `PER_ITEM`, `PER_ITEM_PER_DAY`, `PER_TRIP`, `PER_ROOM_PER_NIGHT`), capacity, min/max quantity, inclusions | CHECK price ≥ 0, `1 ≤ min ≤ max` |
| `vendor_extras` | Optional add-ons (“costs extra”) | CHECK price ≥ 0; unit ∈ event/person/hour/item |
| `vendor_reviews` | Reviews (`is_demo` for seeded ones) | CHECK rating 1..5 |
| `vendor_blackouts` | Dates already taken | unique `(vendor_id, date)` |

Estimates use the same shared function on server and client (`estimateVendorSelection`): quantities outside a package's limits are refused, never clamped. Vendors edit these rows themselves on the vendor website (§6.1g).

### 5.1c Vendor website (migration `vendor_website`, additive)

| Table | Change | Why |
|---|---|---|
| `organizations` | `about`, `city`, `country`, `contact_email`, `contact_phone`, `website`, `cover_url` | The business profile. CHECK `about` ≤ 2000 characters |
| `listing_photos` (new) | Photos a business uploaded (bytes, type, size, SHA-256), one organization each | Shown at `/photos/<id>`. CHECKs: JPEG/PNG/WebP only, 1 byte to 5 MB, size equals the stored bytes |
| `vendor_services` | `active` | A paused option disappears for customers; its bookings stand |
| `bookings`, `vendor_bookings` | `cancelled_by_supplier`, `cancel_reason` | The customer sees who cancelled and why. CHECK: only on a cancelled booking |
| `vendor_bookings.configuration` | also holds `optionName`, `optionSubtitle`, `includes` as agreed (JSON, no migration) | A later change to the listing never rewrites a confirmed booking |

### 5.1d Vendor booking indexes (migration `vendor_booking_indexes`, additive)

Two indexes on `vendor_bookings`, both starting with the vendor, so that a business's bookings are found without reading everyone else's: `(vendor_id, status, end_date, start_date)` for the counts per state, `(vendor_id, confirmed_at)` for recent bookings and the value per month. No column or row changes.

### 5.1e Event checklist (migration `event_checklist`, additive)

Two event types (`ENGAGEMENT`, `GRADUATION`), `workspaces.checklist_started_at` (when the recommendations were put on the list; empty: when the event is next opened) and `workspace_tasks.reopened_for` (what an item was unticked for). Suggested tasks people had already added keep everything they hold; only their internal `suggested_key` gets the name the recommendation has now, so that no event ends up with both.

### 5.1f Venue search indexes (migrations `venue_place_index`, `venue_name_search_index`, indexes only)

`venues_place_order_idx` holds each place's published venues in listing order, with the columns the usual filters read; the location search reads the distinct places and the first venues of each from it (performance.md §5). `venues_name_trgm_idx` finds venues by name; it had been lost in `20261221072049_vendor_marketplace`. Both kinds of text index are declared in `schema.prisma` now, so that a generated migration keeps them.

### 5.1g Destinations and flights (migrations `vendor_place_index`, `flight_plan_items`, `flight_bookings`, additive)

| Table | Change | Why |
|---|---|---|
| `vendors` | index of the published ones by country and city | the destination filter |
| `workspace_items` | source `FLIGHT`, `flight_booking_id`; the table's CHECKs extended to it | a saved or booked flight is an item of the plan like any other |
| `flight_bookings` (new) | trip, passengers, fare, discount, taxes, total, the airline's reference, `is_sample` | CHECKs: the total is fare − discount + taxes; a sample has a reference that starts with `TEST-`, and nothing else has. UNIQUE (`customer_id`, `idempotency_key`) |

### 5.1h Invitations for guests (migrations `anniversary_event_type`, `guest_invitations`, additive)

| Table | Change | Why |
|---|---|---|
| `workspaces` | event type `ANNIVERSARY` | anniversaries have a checklist and an invitation of their own |
| `guest_invitations` (new) | one per event: design, the planner's own words, picture, how many people each guest may bring, whether to ask about dietary needs, the shared link's key | a word that is left empty follows the event, so a new date or venue needs no second edit |
| `workspace_guests` | `invite_token` (UNIQUE, made by the database, also for guests who were there before), `responded_at`, `plus_ones_allowed`, `joined_by_link` | every guest has a link and an answer of their own |

### 5.2 Planned tables and relationships

```
Organization 1─* Venue 1─* Space (bookable room/area)
Space 1─* Media (gallery; private originals, public derivatives)
Space 1─1 SpaceDimensions, Space *─* Facility, Space *─* AccessibilityFeature
Space 1─* AvailabilityRule (weekly opening windows) / AvailabilityException (blackouts, custom openings)
Space 1─* PricingRule (base, day-of-week, time-band, seasonal, min-duration, fees) → evaluated into Quote
User 1─* Selection (list: MY_CHOICES | MAYBE, target: venue/space/vendor service) — never holds inventory
User 1─* Quote (server-computed, immutable, expires) 1─0..1 BookingRequest
BookingRequest *─1 Space ; BookingRequest 1─0..1 Booking
Space 1─* Reservation (kind HOLD|CONFIRMED, tstzrange period)  ← EXCLUDE USING gist (space_id =, period &&)
Booking 1─1 Event (workspace, unique booking_id) 1─* ChecklistItem (generated from ChecklistTemplate)
Event 1─* EventCollaborator ; Event 1─* ScheduleItem ; Event 1─* Guest 1─0..1 Invitation (token, RSVP)
Event 1─* FloorPlan (versioned JSON document) 1─* SeatAssignment *─1 Guest
Organization(kind VENDOR) 1─* VendorService ; Event 1─* QuoteRequest 1─* VendorQuotation
Event 1─1 Budget 1─* BudgetLine ; Payment *─1 (Booking | VendorQuotation) ; LedgerEntry (double-entry, append-only)
PaymentWebhookEvent (provider_event_id unique) ; IdempotencyKey (scope, key unique, request hash, response)
Conversation 1─* Message ; Notification *─1 User ; OutboxEvent (transactional outbox)
```

Conventions:
* Primary keys: UUID v4 generated by Prisma (`@default(uuid())`), never sequential IDs in URLs.
* Timestamps: `timestamptz`, stored UTC. Booking periods are **half-open** `[start, end)` (`shared/src/domain/time-range.ts`), so back-to-back bookings do not overlap.
* Money: **integer minor units** + ISO-4217 currency (`shared/src/domain/money.ts`). Never floating point.
* Every tenant-owned table carries `organization_id`; every query on it is scoped by the caller's membership.
* Soft delete only where business/legal retention requires it; otherwise hard delete + audit entry.

### 5.3 Double-booking prevention (enforced by the database; Phase 1 implements it on `bookings`, the general design below adds holds/spaces later)

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES spaces(id),
  period tstzrange NOT NULL CHECK (lower(period) < upper(period)),
  kind reservation_kind NOT NULL,            -- HOLD | CONFIRMED
  booking_request_id uuid, booking_id uuid,
  expires_at timestamptz,                    -- required for HOLD
  EXCLUDE USING gist (space_id WITH =, period WITH &&)
);
```

* The exclusion constraint is the **source of truth**; application-level availability checks are advisory (for UX) only.
* Confirmation runs in one transaction: lock the booking request row (`SELECT … FOR UPDATE`), delete expired holds for that space/period, convert/insert the `CONFIRMED` reservation, create `Booking`, `Event`, checklist, outbox event. A constraint violation (`23P01`) maps to `409 SLOT_UNAVAILABLE`.
* Buffers (setup/cleanup time) are added to the stored period, not checked in application code.

---

## 6. API structure

* Base path: `/api/v1` (`shared/src/contracts/api.ts`). Breaking changes require `/api/v2`; additive changes are allowed within a version.
* JSON only. Unsafe methods with a body must send `Content-Type: application/json` (else `415`).
* Success envelope: `{ "data": … }`; list envelope: `{ "data": [...], "page": { "nextCursor": string|null, "limit": number } }`.
* Error envelope: `{ "error": { "code": ErrorCode, "message": string, "requestId": string, "details"?: [...] } }`. Codes are a closed enum in `shared/src/contracts/errors.ts`.
* Pagination: cursor-based (`?cursor=<id>&limit=1..100`, default 20). Offset pagination is not used for unbounded tables.
* Every response carries `X-Request-Id`.

### 6.1 Implemented endpoints

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/health/live`, `/api/v1/health/live` | – | Liveness |
| GET | `/health/ready`, `/api/v1/health/ready` | – | DB readiness (`503` when DB unavailable) |
| POST | `/api/v1/auth/register` | – | Always `202` (no account enumeration) |
| POST | `/api/v1/auth/login` | – | Sets `sid` (HttpOnly) + `csrf_token` cookies |
| POST | `/api/v1/auth/logout` | session + CSRF | Revokes session |
| GET | `/api/v1/auth/me` | session | Current user |
| POST | `/api/v1/auth/email/verify` | – | Consumes verification token |
| POST | `/api/v1/auth/email/resend` | session + CSRF | Issues a new verification token |
| POST | `/api/v1/auth/password/forgot` | – | Always `202`. Only where email is sent (`EMAIL_DELIVERY`), like `/auth/email/resend`; otherwise `404` |
| POST | `/api/v1/auth/password/reset` | – | Consumes reset token, revokes all sessions |
| POST | `/api/v1/organizations` | session + CSRF | Creator becomes `OWNER` |
| GET | `/api/v1/organizations` | session | Caller's organizations (cursor paginated) |
| GET | `/api/v1/organizations/:orgId` | membership (`org:read`) | `404` for non-members |
| GET | `/api/v1/organizations/:orgId/members` | `members:read` | `403` member w/o permission, `404` non-member |
| GET | `/api/v1/admin/audit-logs` | platform `ADMIN` | Cursor paginated |

### 6.1a Phase 1 endpoints

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/v1/venues?location&date&eventType&guests&category&featured&cursor&limit` | – | Published venues only; strict query validation; `limit ≤ 50`; `Cache-Control: no-cache` with an `ETag` (a listing is never shown from a cache without asking whether it still stands) |
| GET | `/api/v1/venues/:slug` | – | Full detail (gallery, spaces, pricing, policy, hours, conditions, reviews) |
| GET | `/api/v1/venues/:venueId/availability?date=YYYY-MM-DD` | – | Opening windows + anonymous busy blocks for one local day (`no-store`) |
| POST | `/api/v1/venues/:venueId/quote` | – | Server-computed availability issues + price breakdown; creates nothing |
| GET / PUT / DELETE | `/api/v1/me/selections[/:venueId]` | session (+ CSRF) | Maybe / My Choices |
| POST | `/api/v1/booking-requests` | session + CSRF + `Idempotency-Key` (+ verified email where email is sent) | Re-validates availability and price; `expectedTotalMinor` only for drift detection |
| GET | `/api/v1/booking-requests`, `/api/v1/booking-requests/:id` | session | Own requests only |
| POST | `/api/v1/booking-requests/:id/withdraw` | session + CSRF | Own PENDING only |
| GET | `/api/v1/organizations/:orgId/booking-requests` | `bookings:read` | Venue inbox (customer name/email included) |
| POST | `/api/v1/organizations/:orgId/booking-requests/:id/accept` | `bookings:respond` + CSRF | A time that is already booked is refused before the venue's lock; then one transaction: lock → check again → CAS → booking (exclusion constraint) → event workspace → audit |
| POST | `/api/v1/organizations/:orgId/booking-requests/:id/decline` | `bookings:respond` + CSRF | Optional reason |
| GET | `/api/v1/bookings` | session | Own confirmed bookings |
| GET | `/api/v1/events`, `/api/v1/events/:id` | session | Own workspaces; planning modules reported as `NOT_AVAILABLE_YET` |

### 6.1b Frontend routes (Phase 1)

`/` (signed-out landing → signed-in users redirected to `/venues`), `/login`, `/register`, `/forgot-password`, `/reset-password` (token in URL fragment), `/verify-email`, `/venues` (hero, search, categories, 3D featured carousel, recommended), `/venues/[slug]` (gallery, scroll-reveal sections, sticky scheduler), `/planning` (Maybe · My Choices · Booking requested · Confirmed), `/events/[id]` (workspace), `/account`. `/manage` was the venue inbox; it now redirects to the vendor website (§6.1g).

**Visual system:** see §6.1c.

### 6.1c Visual system & motion (Phase 1 review, 2026-12-18)

The redesign is "Grand Hotel": editorial and photographic, with restrained gold detailing. It uses one layout and type system with three palettes (`data-theme`). The palette is server-rendered from a cookie, so there is no flash. It is chosen with three icons (`ThemeSwitcher`: diamond, moon, sun; the chosen one is raised and filled in), and the page fades over to it in 0.3 s with the browser's view transition; without that, or with reduced motion, it changes at once.

| Mode | Ground | Surfaces / ink | Accent |
|---|---|---|---|
| Classic | cream `#f5efe4` | emerald `#1b3a2f` bands (featured carousel, footer, primary buttons) | champagne `#b48a4a` |
| Dark | near-black `#11100e` | warm charcoal cards | champagne |
| Light | white | ink-black buttons and footer | bronze |

* **Type.** Cormorant Garamond for display and Inter for UI, both self-hosted with `next/font`. Eyebrows are letter-spaced small caps with a hairline rule.
* **Layout.** The header is sticky and nearly opaque (page text must not show through the links); it elevates on scroll (CSS scroll-driven). Heroes are full-bleed photographic slideshows with a glass search panel. The category rail is sticky. Sections alternate grounds.
* **Components:**
  * `HeroSlideshow`: stacked crossfading frames with Ken Burns zoom, caption, progress and pause.
  * `VenueCarousel`: 3D coverflow that glides without stopping, one card a second. `lib/conveyor.ts` gives every card the same looping path (Web Animations API; transform and opacity only), one step apart, so laps have no seam. It has no controls; each card is a link, and the cards can be dragged either way while pressed (a hold or drag never follows the link).
  * `VenueGallery`: crossfade with thumbnails.
  * `VenueCard`: image with a price pill and demo badge, then eyebrow, title, tagline and meta.
  * Category tiles, the home "steps" grid and the featured mosaic.
  * `SiteNav`: one bar on wide screens; at 1040 px and below, a menu panel that scrolls on short screens and closes on Escape, outside click and navigation. `NavLink` marks the current page.
  * `.data-table--stack`: wide tables become one card per row when their column is too narrow (container query).
  * `Picture`: responsive `<img>`, see security.md §5.
* **Motion:**
  * Buttons get a shine sweep and arrow nudge on hover.
  * Cards get a lift, an image zoom and a shade on hover.
  * Grids stagger in, using CSS `nth-child` delays with a scroll reveal. Only sections the script finds outside the screen are hidden until they come into view, so a page without its scripts is never blank.
  * Page transitions use `app/template.tsx` (`.page-enter`).
  * Images crossfade.
  * Only `transform` and `opacity` are animated.
* **Automatic movement (`useAutoplay`).** The home and sign-in slideshows and the gallery have a visible pause/play button (WCAG 2.2.2 Pause, Stop, Hide). The `/venues` photo header (`controls={false}`) and the featured carousel have none, by product decision (2026-12-19): the carousel holds only while hovered, pressed and held, or focused by keyboard, which is weaker than WCAG 2.2.2 asks for. Each one pauses while the tab is hidden or the region is off-screen. Interactive carousels also pause while a mouse hovers them or keyboard focus is inside them, but focusing the toggle itself does not pause them. Under `prefers-reduced-motion` they start stopped, and the featured carousel becomes a still row that people scroll. The progress bar is a CSS animation whose `animationend` advances the slide, so no timers drift and no inline styles are written. Where each one runs:
  * featured carousel ("Spaces worth the journey");
  * hero slideshows on `/`, `/venues` and the auth pages;
  * the venue photo gallery.
* **Breakpoints:** 1100, 1040 (menu), 960 and 640 px. Layout was checked in screenshots at 1440, 834 and 390 px in all three modes, with no console or CSP errors.
* The Pinterest reference could not be opened from the build environment. The 3D layered coverflow is an interpretation of the requested 3D venue browsing. Photography is from Unsplash under the Unsplash License.

### 6.1d Vendor marketplace endpoints and routes

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/v1/vendors?category&location&date&guests&tags&sort&featured&cursor&limit` | – | Published vendors only; `tags` = comma-separated `key:value` facets validated per category; `date` checked in the vendor's time zone (lead time, working days, blackouts); keyset pagination; `Cache-Control: no-cache` with an `ETag` (a listing is never shown from a cache without asking whether it still stands) |
| GET | `/api/v1/vendors/categories` | – | Vendor count and a cover photo per category |
| GET | `/api/v1/vendors/:slug` | – | Detail: gallery, options (`services[]`: slug, subtitle, capacity, features, `images[]`, own `unavailableDates`) → packages + extras + specs, reviews, availability (blackouts for the next 365 days). A `date` search keeps a vendor while at least one of its options is free that day |

Frontend: `/explore` (hub: venues first, then the nine categories; 3D featured-vendor carousel; how pricing works), `/explore/[category]` (hero, category rail, GET filter form with facet chips, results, 3D carousel, category showcase — menu mosaic, vehicle/room filmstrip, portfolio wall or equipment catalogue — and all vendors; `venues` redirects to `/venues`), `/vendors/[slug]` — the vendor first: cinematic cover, name, story, badges; then **every option** as a 3D-hover card (own photo, model, seats/guests, key details, starting price) plus a side-by-side comparison table; a vendor with a **single option** shows it directly (gallery, facts, details, package selector, availability) with no selection step; about, vendor gallery, coverage, terms, reviews, sticky availability checker — `/vendors/[slug]/[option]` (option gallery with credits, name/model, key facts, features, details, package selector for that option only, its own calendar = vendor calendar + option blackouts, other options; single-option vendors redirect 308 to the profile, unknown options 404), `/vendors` → `/explore`. Styles live in `src/styles/marketplace.css` with new class names only; the venue marketplace files are untouched, and the vendor carousel (`ShowcaseCarousel`) reuses the venue carousel's behaviour and styles without modifying `VenueCarousel`.

### 6.1e My Event Workspace (customer planning)

**Model** (`prisma/migrations/20261222090000_event_workspace`): `workspaces` (name, type, optional location/dates/guests/budget, cover, ACTIVE/ARCHIVED, `version`) → `workspace_members` (one OWNER enforced by a partial unique index; ADMIN, EDITOR, VIEWER), `workspace_invitations` (sha256 token hash, channel ACCOUNT/PHONE/LINK, 14-day expiry, never OWNER), `workspace_items` (category, SAVED/SELECTED, source VENUE/VENDOR_OPTION/CUSTOM, stable listing/option slugs, configuration JSON, **price snapshot** with lines, `listing_state` AVAILABLE/CHANGED/UNAVAILABLE, `pending_price`, optional `booking_id`, soft delete), `schedule_entries`, `workspace_tasks` (one level of subtasks), `idea_collections`/`ideas`, `guests`, `suggestions` (+ attachments, comments, append-only `suggestion_events`), `workspace_files` (bytea), `workspace_records`, append-only `workspace_activity`, `notifications` (+ preferences). CHECK constraints guard dates, price shape (AWAITING ⇔ no total), BOOKED ⇒ booking, plus-ones 0–20, file size/MIME.

**Roles** (`shared/src/catalog/workspace.ts`, enforced by `requireWorkspace(action)` on every route; non-members get 404): Owner — everything, the only one who chooses items, decides suggestions, accepts price changes and manages members. Admin — saves alternatives, manages tasks, guests, records and invitations (not admin), suggests. Editor — ideas, suggestions, comments, uploads, status of tasks assigned to them and their own subtasks. Viewer — reads. Archived workspaces are read-only (409).

**Pricing:** the client never sends a listing price. Vendor options are priced with the same `estimateVendorSelection` as the marketplace estimate; venues with `loadSchedulingVenue` + `evaluateSchedule` (the venue quote). Without the needed inputs (package, date and hours) the price is *Awaiting confirmation* and is never counted. Every read of the plan re-checks the listing under a per-item advisory lock: a different price is stored as `pending_price` (CHANGED) with a PRICE_CHANGE record and an owner notification — the saved price stays until the owner accepts; a removed listing becomes UNAVAILABLE (kept, never replaced). A linked confirmed booking freezes the agreed price (BOOKED). Totals are computed on the server per currency (`summarizeBudget`).

**Suggestions** work like pull requests: a proposal (ADD_ITEM, SELECT_ITEM, REMOVE_ITEM, SCHEDULE_ENTRY, TASK, BUDGET, IDEA) with a server-resolved subject and exact listed price; Pending → Approved / Declined / Changes requested (→ revised → Pending) / Withdrawn. Approval applies the proposal in the same transaction after re-pricing (`PRICE_CHANGED` if it moved), exactly as the owner was shown it — an ADD_ITEM lands saved or chosen as proposed (saved by default); it never books or pays.

| Method | Path | Notes |
|---|---|---|
| GET/POST | `/api/v1/workspaces` | cards (progress, preview) / create (name + type required) |
| GET/PATCH/DELETE | `/api/v1/workspaces/:id` | versioned; delete owner-only |
| POST | `…/:id/duplicate`, `/archive`, `/restore` | owner |
| GET | `…/:id/overview` | dashboard in one request |
| GET/POST | `…/:id/items`, `…/items/import-selections`; PATCH/DELETE `…/items/:itemId`; POST `…/restore`, `…/replace`, `…/accept-price` | plan + budget |
| GET | `…/:id/budget`, `…/:id/bookings` (owner's own confirmed bookings, to link) | |
| CRUD | `…/schedule`, `…/tasks` (+ `/tasks/suggestions`), `…/ideas`, `…/collections`, `…/guests` (+ `/import`, `/export.csv`), `…/records` | soft-delete + restore where undo is offered |
| GET/POST/DELETE/PATCH | `…/people`, `…/invitations`, `…/members/:userId`, `…/leave` | |
| GET/POST/PATCH | `…/suggestions`, `…/suggestions/:sid` (+ `/decision`, `/withdraw`, `/comments`) | |
| POST/GET | `…/files` (raw body, 5 MB, own rate limit), `…/files/:fileId` | private, `nosniff`, attachment for PDFs |
| GET/POST | `/api/v1/invitations/:token`, `/api/v1/invitations/accept` | preview is public; accept requires sign-in |
| GET/POST/PUT | `/api/v1/me/invitations`, `/me/notifications` (+ `/:id/read`, `/read-all`), `/me/notification-preferences` | |

Frontend: `/my-events` (event cards with cover, progress, chosen-item preview; archived; pending invitations), `/my-events/new` (three-step wizard with photo cards; only type and name required), `/my-events/[id]/…` — one layout (`WorkspaceShell`: cover photo identity, role, autosave indicator, edit details, duplicate/archive/delete, sticky section navigation) around nine sections; `studio/[category]` per category; `people/suggestions/[sid]` thread; `/notifications`; `/invite/[token]`. Vendor option pages get **Add to my event** (`AddToWorkspace` inside `PackageSelector`, optional prop): it sends the exact package, quantities and extras shown in the estimate and offers Choose (owner), Save for later (owner/admin), Suggest (editor) and Save photo to ideas. Venues are added from the Studio's venue finder (public venue search API) and by importing saved venues, so the protected venue pages are not modified. Styles: `src/styles/workspace.css` (`ws-` classes only), on the marketplace tokens; no inline styles (CSP). Times in the schedule are wall-clock times stored as UTC (no per-workspace time zone yet).

### 6.1f My Events — one marketplace, booking periods and immediate booking (2026-12-22)

**One marketplace, inside the event.** The marketplace views (`components/market/`: ExploreHome, VenuesView, VenueView, VendorCategoryView, VendorProfile, VendorOptionProfile) take a `base` link prefix (`lib/market-links.ts`). The public pages render them with no prefix; the workspace renders the same views under `/my-events/[id]/explore` (`/venues`, `/venues/[slug]`, `/[category]`, `/vendor/[slug]`, `/vendor/[slug]/[option]`), so every card, filter, carousel and profile link stays inside the event and a customer never lands on the separate Explore page. The explore layout loads the workspace and its plan through the API (membership is checked there; foreign or archived events are 404), builds a `PlanningEvent` (planned listings, My Choices / Maybe counts, totals) and provides it to the add and book components. There is no cookie or redirect any more. The workspace overview opens on the ten categories as photo cards (`CategoryCards`). While browsing, the workspace's large navigation is replaced by a small sticky `BrowseBar`: a back-arrow icon (a per-tab trail in sessionStorage returns to the exact previous URL, including filters and the scroll position), an all-categories icon, the event name, and the count and total of My Choices (information only). Adding a listing updates it in place ("In My Choices for …", with Move/Remove), with no forced navigation.

**My Planning.** The main navigation's My Planning is the only place an event's plan is viewed and managed: `/planning/<event id>` (and `/planning/<event id>/<category>` to compare). `/planning` redirects to the event the person last changed something in (`lastPlannedAt` on the workspace card, from the activity log). `PlanningNavLink` opens the event being viewed. The event id is always in the address and membership is checked by the API, so plans cannot mix. Inside an event there is no My Planning tab or button; `/my-events/<id>/studio[/<category>]` redirects. Anything saved, requested or booked without an event is listed under "Not in an event" (`BookingDto.workspaceId`, `VendorBookingDto.planItemId`) and never counted. The calendar opens on the first month with a bookable day.

**Availability calendar.** Venues (`GET /venues/:id/calendar`) and vendor options (`/vendors/:slug/options/:option/availability`) return per-day statuses from real data: AVAILABLE, PARTLY_BOOKED, BOOKED, CLOSED, TOO_SOON and PAST. `AvailabilityCalendar` shows them before any date is chosen (green or light = available; red or dark = booked or closed; gray = outside the booking period), highlights the selected date or range, and disables every date that cannot be booked. It reloads after a booking, after a cancellation, after a conflict, and when the tab becomes visible again. Booking is done with period cards: venues offer Morning, Lunch, Dinner and Full Day, showing only the periods the venue offers. Whole-day hires (transport, rentals, accommodation) are booked with two taps, a first and a last day, or one day alone. A summary shows what is booked, when, and the total before "Book now". Customers can cancel future bookings (`POST /bookings/venue|vendor/:id/cancel`): the slot is freed, and the plan item stays in the plan at its listed price, no longer booked.

Category order is `PLAN_CATEGORIES`: Venues, Food & Catering, Transportation, Decoration & Setup, Photography & Media, Rentals & Equipment, Accommodation, Entertainment, Activities & Experiences, Other Services.

**Back navigation.** The bar shows the event, the ten categories (current one marked, direct switching), "← Back to <category>" on profiles and options, All categories, Back to My Planning, My Events and Stop planning here. Listing pages store their URL (category, search, filters) and scroll position in `sessionStorage`; after Add to My Choices / Add to Maybe / booking the customer is returned there with `router.push(url, {scroll:false})`, the scroll position is restored once and a confirmation is shown on the next page only.

**My Choices and Maybe** are the plan statuses `SELECTED` and `SAVED`; items move between them or are removed (owner/admin rules unchanged) and only My Choices count toward the total. **My Planning** (`/planning/[id]`) shows the real items grouped by category: photo, name, supplier, location (`workspace_items.location`), what is included (`details`), price lines, booking label, a link to the listing opened in the planning context, and a Book link that carries `?plan_item=` so the booking confirms that item in place.

**Booking periods** (`shared/src/catalog/booking.ts`): Venues Morning / Lunch / Dinner / Full Day (local windows per venue, `venues.period_windows`, defaults 08–12, 12–16, 18–23, 08–23, clipped to opening hours); Food Morning / Lunch / Dinner / Full Package; Photography, Entertainment, Activities Morning / Afternoon / Evening / Full Day; Transportation, Rentals and Accommodation by whole days (1–30, vehicles never by the hour — hourly packages and extras are not offered, refused by the API and never used as a "from" price); Decoration and Other Services by date. No start/end times or 30-minute slots in the customer flow; older time-based plan schedules and bookings are still read.

**Immediate booking.** `POST /api/v1/bookings/venue` and `POST /api/v1/bookings/vendor` (auth, CSRF, `Idempotency-Key`; a verified email where email is sent) re-check availability and re-price from the listing on the server, refuse a changed price (409 `PRICE_CHANGED`), then confirm in one transaction: a venue booking is a CONFIRMED `bookings` row whose blocked range is exactly the period window (gist exclusion `bookings_no_overlap` → 409 `SLOT_UNAVAILABLE`), plus an ACCEPTED request, the Event, and — when the owner books from an event — a My Choices item (BOOKED, with the label). A vendor booking writes `vendor_bookings` and one `vendor_booking_slots` row per day and period with a unique `(service_id, date, slot)`; a whole-day period occupies every part of the day, so overlaps fail at the database. Availability is per option, so booking one vehicle never blocks another. Public reads: `GET /venues/:id/periods?date&guests`, `GET /vendors/:slug/options/:option/availability`.

**Suppliers** manage their own availability on the vendor website (§6.1g; `/manage` redirects there): offered periods (and venue hours), blocked dates (refused when a booking exists) and booked dates. The endpoints from this phase still work — `GET /organizations/:orgId/availability`, `PUT …/venues/:venueId/periods`, `POST/DELETE …/venues/:venueId/blocked-dates[/:date]`, `PUT …/options/:optionId/periods`, `POST/DELETE …/options/:optionId/blocked-dates[/:date]` (org-scoped, `venues:read` / `venues:write`, audited). The legacy request inbox stays for older requests.

Migrations (additive only): `20261222111930_booking_periods_instant`, `20261222115000_booked_item_vendor_booking`.

### 6.1g Vendor website and dashboard (2026-12-27)

The vendor's side of the same platform: same accounts and sessions, same database rows, same API server. A listing a vendor publishes **is** the row customers browse and book, so nothing is copied or synchronised.

**Pages** (`frontend/src/app/vendor/`)

| Address | What |
|---|---|
| `/vendor`, `/vendor/login`, `/vendor/register`, `/vendor/setup` | Welcome, sign in, sign up, naming the business. No email confirmation and no approval (2026-12-28) |
| `/vendor/dashboard` | Four numbers (active listings, all bookings, upcoming, waiting for an answer), the next bookings, recent activity, six months of booked value and bookings. Nothing else |
| `/vendor/listings`, `/new`, `/[id]?section=` | Image-led cards by state; a new listing starts with its category; the editor has five parts (details, photos, prices, availability, terms), a checklist and the marketplace card as customers will see it |
| `/vendor/listings/[id]/options/[optionId]`, `/new` | One option (a vehicle, menu, room…): photos, own details, packages, additional services |
| `/vendor/availability?listing=&option=&month=` | A calendar per listing or per option: choose days (one, a range, a weekday), make them unavailable or open again; offered periods; bookings on their dates |
| `/vendor/bookings?show=`, `/[source]/[id]` | New, upcoming, confirmed, completed, cancelled; one booking with service, dates, periods, price, inclusions, customer, and only the actions its state allows |
| `/vendor/profile` | The business: name, about, contact, cover |

The site header, footer and theme are the customer site's; `SiteChrome` leaves them out below `/vendor` (not `/vendors`), where the vendor bar takes over. On phones its five sections are tabs at the bottom. The open business is remembered in a `business` cookie, which only selects among the person's own memberships.

**API** (all under `/api/v1/organizations/:orgId`, `backend/src/modules/business/`)

| Method | Path | Permission |
|---|---|---|
| GET | `/dashboard` | `bookings:read`; money only with `finance:read` |
| GET, PATCH | `/profile` | `org:read`, `org:update` |
| GET, POST | `/listings` | `venues:read`, `venues:write` |
| GET, PATCH, DELETE | `/listings/:id` | `venues:read`, `venues:write` |
| PUT | `/listings/:id/photos` | `venues:write` |
| POST | `/listings/:id/publish`, `/unpublish` | `venues:write` |
| POST, PUT, DELETE | `/listings/:id/options[/:optionId]` | `venues:write` |
| GET, PUT | `/calendar/:target/:id`, `…/dates` (target `venue`, `listing` or `option`) | `venues:read`, `venues:write` |
| GET | `/bookings?bucket=`, `/bookings/:source/:id` | `bookings:read` |
| POST | `/bookings/:source/:id/cancel`, `/booking-requests/:id/accept`, `…/decline` | `bookings:respond` |
| POST | `/photos` (raw image, 5 MB, own rate limit) | `venues:write` |

`GET /api/v1/photos/:id` is public: photos on published listings are.

**Categories.** The ten categories share one editor. `shared/src/catalog/listing-forms.ts` says per category what an option is called, which details it asks for, which units it is priced in and which periods it can be booked for, so a form shows only what fits. A venue has its own form (spaces, hourly rate, special rates, fees, opening hours) because it is priced and booked differently.

**Publishing.** A listing starts as a private draft. `publish` is refused (`422 LISTING_INCOMPLETE`, with what is missing) until customers would see something complete, and a live listing cannot be edited into an incomplete one. A listing with bookings can be unpublished but not deleted. `SUSPENDED` belongs to the platform; the owner cannot lift it.

**Prices.** An edit is live for the next customer at once. A confirmed booking keeps the price, option name and inclusions it was made with. A plan item keeps its price and shows the new one for the customer to accept. Packages keep their id when edited, so plans stay linked. Every price change is audited with the old and new amount.

**Availability.** Dates are closed for a whole listing or one option (one vehicle), in one all-or-nothing request that is refused if any of them is booked. Customers' calendars read the same rows.

**Bookings.** Period and day bookings are confirmed at once, so they never wait. Only a venue request for the customer's own hours is "new"; confirming or declining it notifies the customer. A vendor cancels with a reason: the dates open again, the customer is notified, and their plan item returns to its listed price. A customer sees the business's contact details only on a confirmed booking.

**Photos.** The browser turns, resizes (longest side 2400 px) and re-encodes a photo as JPEG before sending it, which also drops its location data. `frontend/src/app/photos/[id]/route.ts` serves it from the site's own origin, and the image optimiser accepts only `/venues/**`, `/vendors/**` and `/photos/**`.

**Look.** `styles/vendor.css` uses the customer site's tokens and three themes. Cards rest flat, so text stays sharp, and tilt towards a mouse with their layers lifting; nothing tilts for touch or reduced motion. No component writes a `style` attribute (CSP). Write `backdrop-filter` without a `-webkit-` line: the build adds that one itself and, when it finds both, keeps only the prefixed line, which Chromium ignores. A frosted element shows what lies behind it only if no element around it, up to the photo, animates its opacity or has a filter; let the frosted element carry its entry animation itself (UI-GLASS-02).

**Leaving and coming back.** `SiteChrome` marks the document so that a new page opens at its top at once instead of gliding there while ignoring the wheel. The venue marketplace pages do not get the mark and behave as they were approved. When a session ends while a form is open, the message offers sign-in in a new tab; what was entered stays on the page.

### 6.1h Vendor website and marketplace as one platform (2026-12-28)

**One order for bookings and changes.** `backend/src/lib/listing-lock.ts` gives every listing a lock that lasts as long as a transaction. A booking holds it shared while it checks the listing, date and price; publishing, unpublishing, editing and closing dates hold it alone. So a booking and a change that arrive together end in one order or the other, never half of each. Bookings do not wait for each other here: the slot index and `bookings_no_overlap` decide between those.

**What customers see is asked for every time.** Public listing answers carry an ETag and `Cache-Control: no-cache`, so a browser may keep a copy but checks it before each use. Opening a link always loads the current page.

**A page left open.** `RefreshOnReturn` (root layout) refreshes a page in place when somebody comes back to its tab or window, or to the page with the Back button. It covers the marketplace, planning and the vendor's dashboard, listings and bookings. What was typed or chosen stays. Both calendars reload their month the same way (`useOnReturn`). A page that somebody keeps looking at does not poll; what it shows is checked again when they book. `PRICE_CHANGED` refuses the booking and shows the new price.

**While a page is on its way.** `NavigationProgress` draws a 2 px line in the gold of the design along the top edge, only when a page takes longer than 100 ms, and never on the venue marketplace.

**Whose limit a request counts against.** The web server passes the visitor's address on in `x-client-address` and proves itself with `WEB_API_KEY`. The API believes the address only with that key. See `security.md` §4.

### 6.1i Event checklist (2026-12-29)

**One list per event.** Creating an event puts what its kind commonly needs on its checklist (`shared/src/catalog/checklist.ts`): a wedding starts with venue, food, cake, decoration, photography, make-up, transportation, music, invitations, guest list and budget; a trip with transport, accommodation, activities, travel documents and budget. No venue is recommended when the event is at home, at the office or at a place of one's own. The customer keeps what fits, removes the rest (with Undo; a removed recommendation can be put back) and adds anything by typing it. There are no stages and no second page: this is the event's former "Tasks" section, now called **Checklist** (same address, `/my-events/<id>/tasks`). Recommendations are ordinary `workspace_tasks` rows with a `suggested_key`; dates, notes, somebody to do it and steps are still there under "Details".

**What ticks itself off** (`shared/src/domain/checklist.ts`) is worked out whenever the list is read and never stored, so nothing can get out of step:

| Item | Done when |
|---|---|
| Venue, food, photography, transportation… | something of that category is booked or in My Choices, from the marketplace or arranged elsewhere |
| Cake, make-up, invitations | the same, told apart from other things in their category by the supplier's tags or by name; a cake does not count as the food |
| Guest list, budget, agenda | the event has a guest, a budget, an entry on the schedule (deadlines and reminders do not count) |
| Permits, travel documents, own items | ticked by hand |

The row says why it is done, and says it honestly: "Booked: …", "Arranged by you: …" or "In My Choices, not booked yet: …". Moving the choice to Maybe, removing it, or its listing disappearing opens the item again; the list compares its choices with their listings each time it is read, like My Planning and Overview do. After a cancelled booking the venue is still a choice, so it stays ticked but reads "not booked yet".

**The customer has the last word.** A tick by hand always counts. Unticking an item that ticked itself is remembered for exactly the things it was ticked for (`reopened_for`): it stays open until something new is chosen, or until that same choice is booked.

**Where it shows.** The full list with its summary (what is completed, what is left) is one page. Overview and My Planning carry one card each with the progress and a link to it. Items that are arranged no longer cause reminders. Changing the kind of event brings the recommendations of the new kind and takes away only those the system put there and nobody touched (no `created_by_id`, still version 1, no steps); anything a person added, changed, ticked or asked for again stays. A copy of an event leaves out what was removed from the original, and it can be put back there. The details form sends only the fields that were edited, so saving a note never undoes a tick, a booking or a teammate's change. Suggested tasks from before keep their text, notes and dates; where two of them mean the same recommendation now, the oldest carries it and the others stay as the customer's own tasks. Events from before this feature get their list once, when they are next opened (`checklist_started_at`); archived events are left as they are.

**Opening it (2026-12-31).** The page's place shows the moment Checklist is pressed (`tasks/loading.tsx`) and the list follows when its data is there; from My Planning, where the whole event has to load first, the button says "Opening…". Each open recommendation has one link with a small arrow to its category inside the event, or to the section where it is arranged. The empty circle shows a faint check, which fills when it is pressed.

**Who may do what** follows the roles of §6.1e: owner and admins change the list, an editor ticks what is given to them and suggests the rest, a viewer looks.

### 6.1j Planning abroad: destinations and flights (2026-12-30)

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/v1/destinations` | – | Countries and cities that have something published |
| GET | `/api/v1/venues`, `/api/v1/vendors`, `/api/v1/vendors/categories` | – | take `country` and, with it, `city`; both optional |
| GET | `/api/v1/flights` | – | Which airline, whether flights can be searched, and whether they are samples; no offers or prices |
| GET | `/api/v1/flights/offers?from&to&departOn&returnOn&passengers` | session | Ticket options with fare, discount, taxes and total |
| POST | `/api/v1/bookings/flight` | session + CSRF + `Idempotency-Key`, planner of the event | Asks the airline for the price again; `expectedTotalMinor` only for drift detection |
| POST | `/api/v1/bookings/flight/:id/cancel` | session + CSRF | Own booking, before departure |

**Destination.** One strip with Country and City stands above venues, Explore and every category (`DestinationFilter`), also inside an event. Without a choice every page asks and shows exactly what it did before. A country covers all its cities; a city also finds vendors who list it among the places they serve. The choice stays in the address, so it can be linked to, survives the change of category and works without JavaScript. Next to it all other filters keep working.

**One name per place** (`shared/src/catalog/places.ts`). Vendors choose the country and type or pick the city. A known city is stored under its one spelling however it was typed ("milano" becomes "Milan"), otherwise the filter would miss it. The country stands at the top of every venue and vendor card and of both 3D carousels.

**Prices of several countries.** "Price: low to high" sorts within each currency and says so; amounts in different currencies are never compared. There is no exchange rate on the platform.

**Navigation.** "Venues" left the main navigation; Explore leads to them and stays marked there. The address `/venues` is unchanged.

**Flights** are searched and booked inside an event (`/my-events/<id>/explore/flights`), because a flight is planned for one. The airline itself is public and looks like a vendor: a tile in the Explore grid and among an event's category cards, a chip in the bar of categories, a card at the head of Transportation (`AirlineCard`, the parts of `VendorCard` in the same places, counted with the others), an item in both showcases and the page `/flights` (`AirlineView`, laid out like `VendorProfile`), which asks which event you are flying for. A search in Transportation lists it for Ethiopia and Addis Ababa; for other places a strip offers the flight there (`FlightsEntry`). What it shows is in `lib/airline.ts`. It is listed whether or not flights are on (`FlightService.available`); that decides only the search, the booking terms and the strip. It is not a row in `vendors`. The only airline is Ethiopian Airlines, behind the interface `FlightProvider`; today only made-up sample flights exist, labelled everywhere and refused in production. Offers are named by id and priced by the server. Booking places the order outside any transaction, then keeps it in a short one under a lock per event and offer; an order that could not be kept is cancelled with the airline. A flight counts under Transportation but ticks nothing off the checklist: it is not the wedding car. Editors cannot suggest flights. What a real connection takes: [`ethiopian-airlines.md`](ethiopian-airlines.md).

**Sample listings abroad** (development seed only): nine vendors each in Italy, France, Norway and Iceland and eight venues (Milan, Como, Paris, Nice, Oslo, Bergen, Reykjavik, Selfoss). They are fictional, use photos the project already had, and are not featured, so the usual recommendations stay as they were.

### 6.1k Invitations and answers on the Guests page (2027-01-01)

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET/PUT | `/api/v1/workspaces/:id/guest-invitation` | members / `guests:manage` | the event's invitation; `version` against overwriting each other |
| PUT | `…/guest-invitation/link` | `guests:manage` | turns the shared link on or off; on again makes a new one |
| POST | `…/guests/contacts` | `guests:manage` | up to 500 chosen people: name, number, group; a number already on the list is not added twice |
| GET | `/api/v1/rsvp/:token` | the key in the address | the invitation, with this guest's own answer and nobody else's |
| POST | `/api/v1/rsvp/:token` | the key + this site's own page | Accept, Decline or Maybe, plus-ones, dietary needs; as often as needed until the event is over |
| GET | `/api/v1/rsvp/:token/picture` | the key in the address | the picture on the invitation |

**The kind comes from the event** (`shared/src/catalog/invitation.ts`). Eleven kinds, 24 designs. A custom event is recognised by what it is called; a type the owner chose is never overridden. A design's key is what a saved invitation remembers, so keys stay when a design is redrawn.

**The look (redesigned 2027-01-01).** A design is one picture in one light with the lettering set into it: a 2:3 front, and a letter on paper inside. The pictures are in `frontend/public/invitations` (1200 and 480 px wide and a few blurred pixels; `CREDITS.md` there says where they come from); they show no recognisable faces. Seal, moving light and the way of opening are in `frontend/src/lib/invitation-art.ts`, colours, typefaces and the place of the title in the blocks at the end of `styles/invitation.css`. A new design is a catalogue line, a picture, a line in `LOOKS` and one block of CSS. The lettering is sized from the front itself, so the same card is a thumbnail, the editor's preview and a guest's first screen.

**Opening it.** Weddings, engagements, anniversaries, birthdays, graduations, gatherings and other occasions come in a sealed envelope: the flap turns, the card is drawn out and grows into the picture of the page (`InvitationStage.tsx` measures where to). Concerts, company events, parties and journeys open as two doors. It is all CSS 3D, without a library, takes 3.5 seconds, and with reduced motion the page is simply there. On a phone the letter slides over the picture; on a screen wider than it is high the picture stands still beside it.

**Any language.** Titles may be in any script: what the host writes runs in its own direction (`dir="auto"`), a typeface that lacks a letter gives way as a whole (`data-letters`), Arabic, Devanagari, Han or Ethiopic titles are never slanted or set tightly, and the seal finds the two names of a couple in a dozen languages (`initialsOf`). The pictures show no one country's customs.

**One place.** The invitation stands at the top of My Event → Guests; the editor, the preview and the contact chooser are dialogs of that page. There is no second guest or invitation area.

**Contacts.** Websites can open a phone's contact list only in Chrome on Android (Contact Picker API, https). There the phone itself asks for permission and hands over only the people who were ticked. Everywhere else the page says so and takes a contacts file (`.vcf`), which is read in the browser. Either way nothing leaves the device before "Add guests", and then only the people chosen. Everyone starts in the group Other: the platform does not guess who is family.

**Links.** Every guest has their own (`/rsvp/<key>`), sent with the phone's share menu or copied. The shared link for a group chat is off until asked for; whoever answers there gives a name, is added to the list and goes on with a link of their own. The platform sends no messages itself.

**The list follows by itself.** While the Guests page is open and visible it asks every 20 seconds whether anything changed and redraws only then. Editing a guest sends only the fields that were changed, so an answer that arrives meanwhile stays.

### 6.2 Planned endpoint groups

`/venues`, `/venues/:id/spaces`, `/spaces/:id/availability?start&end`, `/spaces/:id/quotes`, `/selections`, `/booking-requests`, `/bookings`, `/events`, `/events/:id/checklist`, `/events/:id/guests`, `/events/:id/floor-plans`, `/vendors`, `/quote-requests`, `/payments`, `/webhooks/payments/:provider`, `/conversations`, `/notifications`, `/organizations/:orgId/employees`, `/uploads`.

---

## 7. Authentication

* **Credentials:** email + password. Password 12–128 chars (upper bound prevents hashing DoS). Hash: argon2id (m=19 MiB, t=2, p=1).
* **Sessions:** 256-bit random opaque token in `sid` cookie (`HttpOnly`, `SameSite=Lax`, `Secure` in production, `Path=/`). Only the SHA-256 hash is stored. Absolute lifetime `SESSION_TTL_HOURS`, idle timeout `SESSION_IDLE_TIMEOUT_MINUTES`; `last_used_at` is written at most every 5 minutes (write amplification control). A new session is created on every login (no fixation). Password reset revokes all sessions.
* **CSRF:** per-session synchronizer token. Its hash is stored on the session; the raw value is returned at login and in a readable `csrf_token` cookie. Unsafe requests authenticated by cookie must send `X-CSRF-Token`; compared in constant time. Plus Origin allowlist check and JSON content-type requirement.
* **Email verification / password reset:** single-use, hashed, expiring tokens (`user_tokens`). Forgot-password and register responses are identical whether or not the account exists.
* **Brute force:** per-IP rate limit on auth routes + per-account lockout (`LOGIN_MAX_FAILED_ATTEMPTS` within lockout window → locked for `LOGIN_LOCKOUT_MINUTES`). Failed logins against unknown emails still run a dummy argon2 verification (timing equalization).
* **MFA readiness:** `users.mfa_enabled` exists; session model supports a future `mfa_verified_at` step-up. TOTP/WebAuthn **[PLANNED]**.

## 8. Authorization

Two layers, both enforced **only on the server**:

1. **Platform role** (`users.platform_role`): `USER`, `ADMIN`. `requirePlatformRole('ADMIN')`.
2. **Organization role** (`memberships.role`): `OWNER`, `MANAGER`, `STAFF`, mapped to permissions in `shared/src/authz/permissions.ts` (e.g. `org:read`, `org:update`, `members:read`, `members:manage`, planned `venues:write`, `bookings:respond`, `finance:read`). `requireOrgPermission(permission)` loads the caller's membership for `:orgId` in one indexed query.

Object-level rule: a resource is fetched **with** its tenant/owner predicate (`WHERE id = $1 AND organization_id = $2`), never fetched and then compared. Non-members receive `404` (no existence oracle); members lacking a permission receive `403`. The frontend may use the shared permission matrix only to hide UI — it is never a security boundary.

## 9. Integrations [PLANNED]

| Integration | Pattern |
|---|---|
| Flights | `FlightProvider` (`search`, `price`, `book`, `cancel`) exists with sample flights; Ethiopian Airlines' own service is not connected ([`ethiopian-airlines.md`](ethiopian-airlines.md)). |
| Payments | `PaymentProvider` interface (`createIntent`, `verifyWebhook`, `refund`). Webhooks: raw-body signature verification, provider event id uniqueness, idempotent state transitions, ledger entries in same transaction. Amounts always taken from server-side records. |
| Email | Off (`EMAIL_DELIVERY=off`, decided 2026-12-30): no mail is sent, nothing waits for one, and an address nobody confirmed is never stored as confirmed. `Mailer` is the interface a provider would implement; sending would move to an outbox worker. |
| Object storage | Presigned PUT to quarantine bucket → scan job (ClamAV + magic-byte MIME check + re-encode images) → promote to private bucket → derivatives served via CDN with signed URLs where private. |
| Maps/geocoding | Server-side calls only, allowlisted hosts (SSRF control), cached. |

## 10. Data flow examples

**Login:** `POST /auth/login` → validate (shared Zod) → rate-limit → find user by normalized email → lockout check → argon2 verify → create session (token+csrf hashes) → audit `auth.login.succeeded` → set cookies → `200 {user, csrfToken}`.

**Booking confirmation (planned):** owner `POST /booking-requests/:id/accept` → `requireOrgPermission('bookings:respond')` scoped to request's venue org → transaction (lock request, re-validate quote, insert CONFIRMED reservation [exclusion constraint], create Booking, Event workspace, Checklist from template, OutboxEvent `booking.confirmed`) → commit → worker sends notifications.

## 11. Development conventions

* TDD is mandatory — see `tdd.md`. No feature merges without its tests.
* All request/response shapes live in `shared/src/schemas`; never duplicate them.
* Routes are thin; services own logic; pure functions get unit tests; DB behavior gets integration tests against real PostgreSQL (no mocking the database for integration).
* Errors: throw `AppError` subclasses; never `res.status(500)` ad hoc. Never leak stack traces or DB messages.
* Logging: structured, with `requestId`; never log secrets, tokens, passwords, full card data, or raw PII beyond IDs.
* Migrations: forward-only, reviewed SQL, generated via `prisma migrate dev`; production uses `prisma migrate deploy`.
* Configuration: only via validated env (`backend/src/config/env.ts`); the process exits on invalid config.
* Formatting/linting: ESLint flat config; `npm run verify` must pass before merge.
