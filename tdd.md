# Test-Driven Development Standard

**A feature is not complete until its required tests exist, are meaningful, and pass in CI.** This applies to every feature, without exception.

## 1. Mandatory cycle: RED → GREEN → REFACTOR

1. **RED** — Write a failing test that expresses one requirement (by its ID from `traceability-matrix.md`). Run it and *see it fail for the expected reason* (an assertion failure, not a syntax/import error).
2. **GREEN** — Write the minimum production code to make it pass. Run the full relevant suite.
3. **REFACTOR** — Improve names/structure/duplication with all tests green. No behavior change.
4. Repeat. Commit at green. The PR description lists the requirement IDs covered.

Planned work is captured as `it.todo('REQ-ID …')` in `backend/tests/specs/*.todo.test.ts`. Starting a feature means converting its todos into real failing tests (RED) — never into empty passing tests.

## 2. Test layers

| Layer | Tool | Location | Scope | DB |
|---|---|---|---|---|
| Unit | Vitest | `shared/tests`, `backend/tests/unit`, `frontend/tests/unit` | Pure logic, schemas, middleware in isolation, components | None |
| Integration | Vitest + Supertest | `backend/tests/integration` | HTTP → service → real PostgreSQL | Isolated `*_test` database, truncated before each test |
| Component | Vitest + React Testing Library + user-event | `frontend/tests/unit` | Render, interaction, accessibility queries by role/label | None (fetch stubbed at the network boundary) |
| End-to-end | Playwright | `frontend/tests/e2e` | Real browser → Next.js production build → Express → `*_e2e` database | Isolated |
| Security | Vitest/Supertest (+ Playwright for headers) | tagged `SEC-*` in test names | Authn/authz/IDOR, CSRF, headers, limits | As above |
| Performance | k6 | `backend/tests/load` | Load/stress/spike/soak, search (100k venues), 50-way booking contention | Dedicated `*_load` DB via `npm run load:env` |

## 3. Required cases for every feature

- [ ] **Positive** paths for each behavior.
- [ ] **Negative** paths: invalid state, missing resources, forbidden actions.
- [ ] **Invalid input & boundaries:** wrong types, missing/extra fields, empty, min−1/min/max/max+1, enum outsiders, Unicode, oversized payloads.
- [ ] **Authorization & data isolation:** unauthenticated (401), wrong role (403), other tenant/owner (404), admin-only.
- [ ] **Failure handling:** dependency failure (DB down → 503 readiness), external provider errors, timeouts.
- [ ] **Duplicate submission / idempotency:** double-click, replayed requests, same Idempotency-Key.
- [ ] **Concurrency** where state or inventory is shared: parallel requests with `Promise.all`, assert exactly-once outcomes from the database.
- [ ] **Regression:** every bug fix starts with a test that reproduces it (`REG-<issue>` in the test name).

## 4. Prohibited

* Empty tests, tests without assertions, `expect(true).toBe(true)`.
* Weakening an assertion to make a test pass (e.g. `toBeDefined()` instead of checking the value).
* `it.skip` / `describe.skip` / `.only` committed without a linked issue and justification comment (lint rule `no-only-tests`-equivalent enforced via Vitest `allowOnly: false` in CI).
* Mocking the database in integration tests; mocking the unit under test.
* Snapshot tests as the only assertion for logic.
* Tests that depend on execution order or wall-clock time (inject a clock / use explicit timestamps).
* Marking a feature done while its spec file still contains `it.todo` for it.

## 5. Coverage thresholds (enforced; build fails below)

| Package | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| shared | 95 % | 90 % | 95 % | 95 % |
| backend | 85 % | 80 % | 85 % | 85 % |
| frontend (src/components, src/lib) | 80 % | 75 % | 80 % | 80 % |

Coverage is a floor, not a goal: a test without meaningful assertions that raises coverage is rejected in review. Thresholds may only go up.

## 6. Test infrastructure (implemented)

* **Isolated DB:** `backend/tests/helpers/global-setup.ts` creates the `*_test` database if missing, resets the `public` schema and applies migrations with `prisma migrate deploy`. It **refuses** to run unless the database name ends with `_test` or `_e2e`.
* **Clean state:** `resetDatabase()` truncates all application tables before each integration test.
* **Factories:** `backend/tests/helpers/factories.ts` (`createUser`, `createVerifiedUser`, `loginAs`, `createOrganizationWithMember`) build valid data with overridable fields.
* **App under test:** `createTestApp()` builds the real Express app with test config and a capturing `Mailer` so tests can read verification/reset tokens.
* **Serial integration project:** integration tests run in one worker (shared DB); unit tests run in parallel.
* **Frontend:** jsdom environment, `@testing-library/jest-dom` matchers, network stubbed via `vi.stubGlobal('fetch', …)` at the boundary.
* **E2E:** Playwright starts the backend against `event_platform_e2e` (migrated) and a production build of the frontend.

## 7. Definition of Done (per feature)

1. Requirement IDs added to `traceability-matrix.md`.
2. Unit tests for all business logic; integration tests for every endpoint; E2E for the primary user flow; security tests per `security.md` §12; performance test if the feature is on a hot path.
3. `npm run verify` passes (lint, typecheck, tests with coverage thresholds, build).
4. Traceability matrix updated from 🕓 to ✅ with actual test file paths.
5. Docs (`design.md`, `security.md`, `performance.md`) updated if behavior changed.

## 8. Status vocabulary used in reports

* **Passing ✅** — test exists and passed in the last run.
* **Failing ❌** — test exists and fails (must not be merged).
* **Pending 🕓** — specified as `it.todo`; feature not implemented yet. Vitest reports these as "todo".
* **Blocked ⛔** — cannot run in the current environment (e.g. missing tool or infrastructure); the reason is recorded.


## 9. Phase 1 evidence (2026-12-18)

* **Backend:** the integration suites `venues.test.ts`, `selections.test.ts` and `booking-requests.test.ts` were written first and run **RED**: 41/41 failing (routes not mounted, `404`). They were then made **GREEN** (52/52 including organizations). Four failures during GREEN were analysed rather than patched over:
  * the org-permission middleware rejected extra route params (production bug, fixed);
  * the venue factory hard-coded `region` (test-helper bug, fixed);
  * a session idled out after a simulated 6-day clock jump (the test now signs in again);
  * the expected table list in `database.test.ts` changed intentionally (updated, plus a new constraint test).
* **Shared domain:** `zoned-time`, `pricing` and `availability` tests ran RED (module not found) before implementation, 28/28 GREEN.
* **Frontend:** `ThemeSwitcher`, `PasswordField`, password-reset forms, `VenueCarousel`, `SelectionButtons` and `BookingPanel` tests were written first and ran RED (module not found). The new `LoginForm` expectations (`/venues` redirect, safe `next`, toggle) ran RED (3 failing) before the change. Some smaller presentational tests (gallery, card, header, reveal, server API helper) were written **after** the components, to close coverage gaps. This is recorded honestly here.
* **Seed:** `seed-config` and `seed` tests were written immediately after the seed implementation (not test-first).
* **Pending specs:** requirement IDs implemented in Phase 1 were removed from `backend/tests/specs/*.todo.test.ts`. Partially implemented items were reworded so the remaining `it.todo` text describes only what is still missing.

## 10. Final Phase 1 review evidence (2026-12-18)

* **New tests:**
  * `backend/tests/unit/health-router.test.ts` (single-flight readiness, no ETag, timeout → 503).
  * Error-handler cases for P2028 and pool timeout.
  * SRCH-05 keyset pagination across the featured boundary and equal names.
  * A 20-way accept race.
  * `frontend/tests/unit/Autoplay.test.tsx` (16 tests: autoplay, pause on hover/focus/off-screen, toggle, reduced motion, slideshow, gallery, Picture, SiteNav).
  * E2E MKT-02a autoplay + pause, and SEC-CSP-E2E.
* **A test that did not prove what it claimed:** the 20-way integration race passed with the advisory lock and retry removed. It does not reproduce the deadlock that k6 found at 50 concurrent requests. It is kept as a correctness check (exactly one winner); `booking-contention.k6.js` is the evidence for the deadlock fix.
* **E2E corrections, not weakenings:**
  * The autoplay E2E now scrolls the carousel into view, because autoplay is designed to pause while off-screen.
  * The no-inline-style check now also scans the server HTML. It exempts only Next's `<next-route-announcer>`, whose position the framework sets through the CSSOM after hydration.

## 11. My Event Workspace evidence (2026-12-22)

* **Order of work — recorded honestly.** The shared catalogue/domain code (`catalog/workspace.ts`, `domain/workspace.ts`) and the backend services were written **before** their tests, not test-first. The tests were then written against the requirements (not against the code's behaviour) and run GREEN. To show that they can fail for the right reasons, four deliberate mutations were run and reverted:
  * an admin allowed to decide suggestions → WS-SUG-02 failed;
  * the listing-price refresh turned into a no-op → three WS-PRICE tests failed;
  * a non-atomic invitation accept → WS-INV-01 failed;
  * writes allowed in an archived workspace → WS-CRUD-09 failed.
* **RED → GREEN for later changes:** WS-PLAN-11 (import must respect the 300-item cap) was written after the cap bug was found in review; it failed with the cap check disabled and passes with it.
* **Frontend:** the component tests were written after the components. Two mutations were run: letting an editor choose items (WS-UI-04 and WS-UI-05 failed) and sending a price with "Add to my event" (WS-UI-13 failed). One real bug was found by the tests: reading uploaded files through `FormData` was unreliable, so the forms now read `input.files` (WS-UI-37, WS-UI-47).
* **Defects found by the browser tests (WS-E2E):**
  * The wizard's event-type radio was hidden with `pointer-events: none` under its photo, so it could not be clicked. Fix: the invisible radio now covers the whole card.
  * Approving an editor's "add this" suggestion always made the item *chosen*, although the thread told the owner it would be *saved*. Fix: the backend applies the proposal exactly (saved by default). WS-SUG-03 now checks both statuses; the new SAVED assertion fails against the old code.
  * Link prefetching of the ten workspace sections caused about 183 API calls per 20-second journey. The per-IP limit returned 429 and pages broke. Fix: `prefetch={false}` on workspace links, bringing it to about 57 calls; measured in `performance.md` §2. The rate limit itself was not raised.
* **Test budget:** the WS-E2E journeys are marked `test.slow()` (3 × 60 s). On this laptop each one crosses about ten server-rendered pages in roughly 50 s. Assertions are unchanged.
* **No thresholds were lowered.** Adding the workspace UI first dropped frontend coverage below the gate (functions 55 %). It was brought back above every threshold with behavioural tests (`workspace-boards.test.tsx`, `server-api-workspace.test.ts`, extra task tests), not by excluding files.
* **Test files:** `shared/tests/workspace.test.ts`; `backend/tests/integration/workspaces.test.ts`, `workspace-plan.test.ts`, `workspace-collab.test.ts`, `workspace-organize.test.ts`; `frontend/tests/unit/workspace-format.test.ts`, `workspace-ui.test.tsx`, `workspace-boards.test.tsx`, `server-api-workspace.test.ts`; `frontend/tests/e2e/workspace.spec.ts`; `backend/tests/load/workspace.k6.js`. Requirement IDs are listed in `traceability-matrix.md` §5b.

## 12. My Events — unified Explore and planning evidence (2026-12-22/23)

* **Order of work, recorded honestly.** The backend booking and supplier modules were written before their integration tests. The frontend components were also written before their unit tests. All tests were written against the request (§1–§9), not against the code's behaviour.
* **Defects found by the tests and fixed at the root:**
  * a vendor-booked plan item was rejected by a DB check (new migration);
  * `z.record(enum)` required every key;
  * the vehicle "from" price used an hourly package that can no longer be booked (fixed in `refreshVendorStats` and the summary query; checked in SEED-VND-02);
  * the Explore redirect used the server's host name, so the customer lost their session (now a relative `Location`);
  * the planning cookie was `Secure` on plain http;
  * the supplier availability section overflowed at 320–360 px;
  * Maybe-only unpriced items were not marked "not counted".
* **Results.**
  * Lint and typecheck: clean.
  * shared: 265/265, functions 99 %.
  * backend: 317 passed, 122 todo.
  * frontend unit: 279/279.
  * Coverage: every threshold met, none lowered.
  * Playwright: 34/34. In the final full run, 28 passed and 4 timed out under load average ≈ 15 (the carousel timing tests, one booking request still in flight, one page load). Two more were skipped as serial dependants. On rerun at normal load, `phase1.spec.ts` and `responsive.spec.ts` passed 18/18.
  * Builds: shared, backend and frontend all pass.

## 13. My Events — one connected experience evidence (2026-12-24)

* **Defects found by the browser tests and screenshots, fixed at the root:**
  * calendar day cells overlapped at 320 px (`aspect-ratio` with `min-height` widened them);
  * the calendar followed the operating system's dark mode in the Classic theme;
  * a stray space in a homepage photo path (404);
  * My Planning used one full row per category on desktop; the browse bar covered the booking card's corner.
* **Results.**
  * Lint and typecheck: clean. Builds: all pass.
  * shared 265/265; frontend 284/284; backend 321 passed and 122 todo, of which 240 are integration tests.
  * Coverage: every threshold met, none lowered.
  * Playwright: 35/35 in one full run. After the last CSS-only layout changes, the workspace and responsive layout specs were rerun (8/8), not the whole suite.
* An earlier full run had 6 failures: 2 were the 320 px defect, 2 were mistakes in new tests, and 2 were 60 s timeouts under load that did not recur.
* **Not covered:** WS-E2E-04 races two sessions of one account; races between different customers are covered at API level (VEN-PER-03). k6 was not rerun.

## 14. One My Planning in the main navigation evidence (2026-12-27)

* **Defects found by the browser tests, fixed at the root:**
  * a rate-limited request (429) was treated as "signed out" and sent a signed-in customer to `/login` (now only a 401 does; SES-UI-01..04);
  * header and in-event marketplace links preloaded per-person pages, using up the request allowance (SES-UI-05..06);
  * the booking calendar opened on a month without any open day late in the month;
  * cancelled bookings were labelled as confirmed on the old planning page.
* **Results.**
  * Lint and typecheck: clean. Builds: shared and frontend pass; the backend production build was not rerun.
  * shared 265/265; frontend 300/300; backend 322 passed and 122 todo.
  * Coverage: every threshold met, none lowered.
  * Playwright: 36/36 in one full run on the final code.
* **Repeat run:** AUTH-E2E, WS-E2E-04 and WS-E2E-05 three times back to back: 8/9. The one failure was a 429 from the shared per-IP limit (security.md §4), which was not raised.
* **Earlier runs** with swap full on this machine had stalled page changes (sign-in, category links). Forty instrumented sign-ins did not reproduce it, and it did not recur after a reboot. Memory pressure is the likely cause, not a proven one.
* **Not covered:** k6 was not rerun; WS-E2E-04 uses two sessions of one account.

## 15. Vendor website and dashboard evidence (2026-12-27)

* **Order of work, recorded honestly.** Shared schemas, backend services and components were written before their tests; the tests were written against the brief, not against the code. Written first and seen failing: BUS-05e (agreed names and inclusions), VW-UI-02b (a page opens at its top), VW-UI-18b and VW-ED-18b (a session that ends while working), the frosted-bar check in VW-E2E-06, SEED-VND-05 (a new seed leaves edited sample listings alone), PLN-10 ("Back" inside an event), and BIZ-SH-02 with the matching `parseWhole` cases (amounts that can be read two ways).
* **Defects found by tests, screenshots and the layout checker, fixed at the root:**
  * renaming an option or removing an inclusion also changed what a confirmed booking showed (now kept with the booking);
  * the vendor header ran over its edge at 834, 961 and 1100 px, some targets were 21–23 px high, and a draft card's link ran under its buttons (692 findings, now 0);
  * hidden "to do" labels made the phone page wider than the screen, and nothing showed that a strip of tabs continued;
  * after a page change the browser glided to the top for about 0.7 s and ignored the wheel. This is as old as the first commit; WS-E2E-01 caught it. Fixed everywhere except on the venue marketplace, which stays as approved. **That fix first broke "Back" inside an event:** the page being left saved the next page's jump to the top as its own position. WS-E2E-01 caught it in the next full run; a position now counts only while its own address is open (PLN-10);
  * running the seed again would have undone edits the administrator can now make to sample listings, and removed options added there (found by reading the seed before using it on the development database);
  * "12,50" was read as 1,250.00 and "1,5" as 15. A comma now counts only between groups of three digits; anything else is refused with an example;
  * the build dropped the standard `backdrop-filter` line where a `-webkit-` line followed it, so the frosted bars were not frosted. Fixed in `vendor.css`; `globals.css` and `planning.css` still have it (customer site, not changed here).
* **Coverage gate.** The shared workspace failed its own threshold (85.65 % of functions, 95 % required), because the new shared code was only tested through the other two workspaces. `shared/tests/business.test.ts` (BIZ-SH-01..14) closes that, and writing it is what exposed the "12,50" misreading. No threshold was changed.
* **The browser suite and the request limit.** All tests share one address, and the API allows 300 requests per minute and address. On a fast machine WS-E2E-05 was answered 429. The limit stays. `frontend/tests/e2e/test.ts` lets a test wait for the next minute when fewer than 200 requests are left; the busiest test uses 173. The suite takes longer for it. Real customers can meet the same limit, see `security.md` §4.
* **Sabotage checks.** Nine ownership checks (listings; reading and cancelling vendor and venue bookings; reading a request; calendars of a venue, a listing and an option) were removed one at a time. At first some removals went unnoticed, so BUS-07f was added and BUS-01b extended. Now all nine are caught. Every file was restored and compared by hash.
* **A test that proved nothing was rewritten:** the first VW-E2E-07 also passed without the fix. It now records the scroll positions and fails on the old behaviour.
* **Replaced tests.** The old availability form and `/manage` inbox are gone. Their checks moved to the calendar tests (SUP-UI), `AnswerRequest` (BKG-UI) and the vendor journeys; none was dropped. Thirteen `it.todo` entries that are now covered were removed.
* **Browser runs, all of them.** 43 of 46 (one real regression, "Back" inside an event; one page load and one sign-in too slow), 44 of 46 (database connections timed out while the machine was out of memory; both tests passed when repeated), 45 of 46 (one test ran out of its total time, no failed check), 45 of 46 (the 429 above), then 46 of 46 twice. No time limit, threshold or assertion was relaxed.
* **Final results (2026-12-28).** Shared 279, backend 372 (109 `it.todo` for later phases), frontend 416, Playwright 46; lint, types and all builds clean. Coverage is in the README.
* **Checked by hand on the development database.** The vendor account signs in, opens all five sections and signs out at 1440 px and on a phone size: no failed request, console error, missing photo or sideways scrolling. Customers see the published listings; the draft answers 404.
* **Not covered:** email delivery (messages are only written to the API log), load on the new endpoints (k6 not re-run), and browsers other than Chromium.
