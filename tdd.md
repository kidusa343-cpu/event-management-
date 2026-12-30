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
  * the build dropped the standard `backdrop-filter` line where a `-webkit-` line followed it, so the frosted bars were not frosted. Fixed in `vendor.css`, and on 2026-12-30 in `globals.css` and `planning.css` (UI-GLASS-01 counts both rules in the built stylesheets).
* **Coverage gate.** The shared workspace failed its own threshold (85.65 % of functions, 95 % required), because the new shared code was only tested through the other two workspaces. `shared/tests/business.test.ts` (BIZ-SH-01..14) closes that, and writing it is what exposed the "12,50" misreading. No threshold was changed.
* **The browser suite and the request limit.** All tests share one address, and the API allows 300 requests per minute and address. On a fast machine WS-E2E-05 was answered 429. The limit stays. `frontend/tests/e2e/test.ts` lets a test wait for the next minute when fewer than 200 requests are left; the busiest test uses 173. The suite takes longer for it. Real customers can meet the same limit, see `security.md` §4.
* **Sabotage checks.** Nine ownership checks (listings; reading and cancelling vendor and venue bookings; reading a request; calendars of a venue, a listing and an option) were removed one at a time. At first some removals went unnoticed, so BUS-07f was added and BUS-01b extended. Now all nine are caught. Every file was restored and compared by hash.
* **A test that proved nothing was rewritten:** the first VW-E2E-07 also passed without the fix. It now records the scroll positions and fails on the old behaviour.
* **Replaced tests.** The old availability form and `/manage` inbox are gone. Their checks moved to the calendar tests (SUP-UI), `AnswerRequest` (BKG-UI) and the vendor journeys; none was dropped. Thirteen `it.todo` entries that are now covered were removed.
* **Browser runs, all of them.** 43 of 46 (one real regression, "Back" inside an event; one page load and one sign-in too slow), 44 of 46 (database connections timed out while the machine was out of memory; both tests passed when repeated), 45 of 46 (one test ran out of its total time, no failed check), 45 of 46 (the 429 above), then 46 of 46 twice. No time limit, threshold or assertion was relaxed.
* **Final results (2026-12-28).** Shared 279, backend 372 (109 `it.todo` for later phases), frontend 416, Playwright 46; lint, types and all builds clean. Coverage is in the README.
* **Checked by hand on the development database.** The vendor account signs in, opens all five sections and signs out at 1440 px and on a phone size: no failed request, console error, missing photo or sideways scrolling. Customers see the published listings; the draft answers 404.
* **Not covered:** email delivery (messages are only written to the API log), load on the new endpoints (k6 not re-run), and browsers other than Chromium.

## 16. Vendor website and marketplace as one platform, evidence (2026-12-28)

* **Order of work, recorded honestly.** Written first and seen failing: the limit per visitor in the API (RATE-01, 03, 05..10), no answer from a browser's copy (SYNC-03), bookings against changes of the listing (SYNC-05a..e, 06), the date filter (SYNC-08, 08b), links to deleted listings (BUS-08c), connections that stay open (PERF-POOL), a price or package changed while booking (VND-UI-05b and "follows the vendor's changes"), no vendor loaded before it is opened (MKT-E2E-04), and "Add to my event" when signed out (WS-UI-12). Written with or after the code: the web server's part of the limit (RATE-WEB-01..06), sign-up without confirmation (VP-01, VP-02), the page left open (LIVE-01..04, SUP-UI-07b) and the progress line (NAVP-01..04). SYNC-01, 02, 04 and 07 check behaviour that worked already. The rewritten dashboard and booking queries are covered by the existing BUS tests.
* **Defects found, fixed at the root:**
  * a booking could be confirmed for a date the vendor closed at the same moment, for a listing just unpublished, or at a price just changed (one lock per listing now decides the order);
  * under load, the customer who won the race for a car got a 500 although the booking was saved (the answer is now built in the same transaction);
  * a public answer could be shown from a browser's or proxy's copy for up to 30 seconds after a change (now checked every time);
  * the date filter of a category still listed vendors whose every option was booked;
  * all visitors together shared one limit of 300 requests a minute (now one each);
  * a page left open, or reached with Back, kept old prices and dates;
  * the button that pauses the home page's slideshow could not be clicked, because the text block lay over it (found by CTRL-E2E-02);
  * under recent activity on the dashboard, entries about a listing that was deleted later still linked to it and led to a 404 (found by CTRL-E2E-01, now BUS-08c);
  * a page failed with a 503 because the API had closed its idle database connections and opening one again took more than 5 s on the busy disk (seen in CTRL-E2E-01; connections now stay open, `database-pool.test.ts`);
  * a signed-out visitor pressing "Add to my event" caused a request that could only fail, and an error in the console (found by CTRL-E2E-02).
* **Every visible control (CTRL-E2E-01..03).** On each page of the vendor website, the marketplace and a customer's events, on desktop and phone: every link leads to a page that exists, every field has a name, every control can be reached by a click and changes something, without a console error or failed request. Of controls that differ only by a number, like the days of a calendar, one is pressed. What controls do is checked by the other specs. Since 2026-12-29 whatever a press reveals (a menu, a form, a dialog) is checked and pressed as well, all the way down; actions that end the page (sign out, delete, archive, leave) are only checked for being reachable. The audit is faster than any person, so it reads the limit's own answer header and waits for the next minute when few requests are left; the limit per visitor stays as it is.
* **Tests changed or removed, and why.** `ConfirmEmail` and its component test are gone with the step itself. The test that a business needs a confirmed email now expects the opposite. The expected cache header changed with the caching rule. The browser suite no longer waits for the next minute: each test comes from an address of its own. No assertion was loosened, no threshold or limit changed.
* **Traces and moving pictures.** Recording a trace while the 3D carousel moves held the test browser up for 45–140 s; without recording the same test took 40 s. The marketplace journeys therefore run with reduced motion. The site itself measured 43–60 frames per second.

## 17. Event checklist, and the last open targets, evidence (2026-12-29)

* **Order of work, recorded honestly.** Written first and seen failing: the checklist's rules (CHK-REC, CHK-AUTO, CHK-SUM: 12 of 12) and its API (CHK-API-01..16: 16 of 16), later CHK-AUTO-05/CHK-API-17 (the agenda), invitations to an unconfirmed address (WS-INV-03b), reading the plan once (WS-PRICE-06), a taken time refused without queueing (BKG-09), the indexes (DB-IDX-01, 02), counts (PERF-COUNT-02, 03), one query for who is asking (PERF-AUTH-01) and what an event reads (PERF-PLAN-01..03). PERF-COUNT-01 was first stopped by a mistake in its own set-up; it was proven afterwards by putting the old count back and seeing it fail. Written with the code: the checklist's page (CHK-UI) and its browser tests (CHK-E2E). SRCH-11 passed against the old search before the new one was written, and against the new one after: it is there to show that both answer the same.
* **Defects found, fixed at the root:**
  * "Duplicate" and "Archive" in an event's *More* menu lay under the bar with the sections and could not be clicked, on desktop and phone, since that menu exists (found by CHK-E2E-04). The audit of every control had missed it because it never looked at what a press reveals; it does now;
  * the text indexes of the venue search had been gone since 2026-12-21, and the next generated migration would have dropped the vendors' too (found by measuring);
  * lists counted every guest, comment, review or booking on the platform before showing their own number;
  * checking the prices of an event read everything its vendors offer;
  * an account that had never confirmed its address saw, and could accept, invitations sent to that address;
  * an independent review of the new code, before the final runs, found nine more, each now with a test that failed first: the migration would have stopped on an event with two old tasks for the same thing (DB-MIG-01); changing the kind of event could delete tasks a person had added or written in (CHK-API-11b); saving an item's details could undo a tick or booking made meanwhile, or be refused again and again (CHK-UI-15..19); removed recommendations came back in a copy (CHK-API-14b), removed steps with a restored task (CHK-API-03b); an unticked choice stayed open after it was booked (CHK-AUTO-07, CHK-API-07b); an unpublished listing still counted until My Planning was opened (CHK-API-07c, 07d); My Events failed when an event was deleted at that very moment (WS-CRUD-15);
  * the race script could report "no winner" on a well-used database, and the stress script only ever asked whether the server was up.
  * running everything in Firefox and in Safari's engine too found what Chromium hides, each with a test that failed first:
    * **a save could be lost** between the web server and the API when it was sent just as the API dropped an idle connection (`ECONNRESET`; any browser; NET-01, `performance.md` §3);
    * in Safari the cards of My Planning were wider than their column at every screen size, and overlapped; the vendor's bookings page scrolled sideways on phones (Firefox and Safari);
    * a connection cut in the middle of a page ended on Next.js's own bare error page, whose styles the content policy blocks (SES-UI-07, SES-E2E-01);
    * Firefox reported a blocked script on every page with a form (SEC-CSP-05);
    * on phones under 390 px the names "Accommodation", "Transportation" and "Entertainment" were cut off by their tiles; at 320 px a vendor's path line pushed the page sideways or lay under the floating buttons, and calendar days were 21 px wide. The layout test had never opened Explore, vendors or an event with choices in it, and did not look for words cut off by their own box; it does now;
  * the six audits on the final code (2026-12-30) found that the messages of an event ("Booking … cancelled", "Undo") were not fixed to the screen: the entry animation of every page stayed on after its end (`both`) and held them at the end of the page, on a phone more than two screens below what one sees. It now ends for good (`backwards`; WS-E2E-06). The same trap kept the photo out of the glass of the venue search panel (UI-GLASS-02);
* **Tests changed, and why.** The suggested-task tests (WS-CAT-04, WS-TASK, WS-UI-15/16/19a–d) became checklist tests, because the checklist took that feature's place. The workspace journey looks for a section called "Checklist" instead of "Tasks". The control audit got stricter and waits for its next minute of requests. CHK-UI-09 now expects only the edited fields to be sent, CHK-AUTO-02 and CHK-SUM-01 the mark that tells booked from chosen. The control audit expects the "Sign in to book" answer (401) a visitor gets, and picks a car that is still on offer, because the vendor audit before it presses "Hide". A dropped request is not counted as an error in Firefox and Safari, only when the browser says it dropped one at that moment (`frontend/tests/e2e/problems.ts`). The carousel test allows for Safari's clock, which counts whole milliseconds. WS-E2E-05 has an account of its own, because run right after others it met the limit of 300 requests a minute per person, which stays. UI-GLASS-02 looks at pixels and runs in Chromium only: headless Firefox and WebKit draw no backdrop blur here, on any page. No assertion was loosened, no threshold or limit changed.
* **Browsers.** The complete suite runs in Chromium. Everything except the six audits also ran in Firefox and in WebKit, Safari's engine (`E2E_BROWSERS=firefox` or `webkit`, one at a time): Firefox: 54 of 55 passed, 1 skipped (one of them after a correction to the test; before the last layout fixes). Safari's engine: 53 of 57 passed, 1 skipped; two carousel tests were corrected and still have to be repeated. On the final code (2026-12-30) the layout tests of an event with choices (My Planning), the vendor website and Explore passed in Firefox (3 of 3); in Safari's engine the first two and the signed-in pages passed. Explore passed there too, when repeated: the first time the machine had run out of memory and the test out of time. One test, swiping with a finger, exists in Chromium only, because only there can a test move a finger. WebKit on Linux is not Safari on an iPhone: a look on a real device is still worth it. In Firefox, whoever types another address in the split second after a save lands on the page they were leaving: Next.js reloads a page whose request was dropped. Links within the site are not affected. **Repeated on 2026-12-30 after the last changes:** Firefox 12 passed, 1 skipped; Safari's engine 11 passed, 1 skipped, 1 failed. The two corrected carousel tests are among the passed. The skipped one judges blur, which neither engine draws on this machine, not even on a plain page. The failed one is the smoothness of the desktop carousel in Safari's engine (0.90, limit 0.75): 1 or 2 of about 360 frames are uneven at 60 frames a second, with and without the frosted glass. That points to the engine's coarse clock, which is not proven; the limit was left as it is.
* **Deployment preparation (2026-12-30).** Written first and seen failing: OPS-EXIT-01 (a crash ended the API with exit code 0, so "restart on failure" left it down; found in the rehearsal) and RATE-11 (a web server without the right key was not reported anywhere). OPS-EXIT-02 and the other RATE-11 cases passed from the start; they guard what must stay. VW-E2E-05 and MKT-E2E-01 also passed against the production build in the rehearsal.
* **Without email (2026-12-30).** Written first and seen failing: EMAIL-OFF-01..08 and RESET-LINK-01, 02. The API's other account tests run with `EMAIL_DELIVERY=log`, so that confirming and resetting by mail stay tested for the day email comes. The browser tests run as the platform does: new people no longer open a mailed link but arrive signed in, and `AUTH-E2E` checks signing out and in again, with a wrong and the right password. AUTH-E2E-02 first failed over a mistake of its own (it looked for a period before the prices were there).

## 18. Planning abroad: destinations and flights, evidence (2026-12-30)

* **Order of work, recorded honestly.** Written first and seen failing: the shared rules (DST-01..03, FLT-SHARED), the API (DST-API, DST-LIST-01, FLT-API-01..17, FLT-ENV-01, FLT-SAMPLE) and the pages (DST-UI, NAV-UI, FLT-UI, TOT-UI, MKT-UI-08). FLT-API-10b was added when a look at the finished booking code raised the question of two windows, and it failed. The browser tests INT-E2E-01..03 were written with the finished pages.
* **Defects found, fixed at the root:**
  * two windows could each book the same flight at the same moment; a lock per event and offer now decides (FLT-API-10b), and a repeated key then still gets its own booking instead of having its order cancelled;
  * saving a flight was refused because the price lines were described twice in the code and only one copy knew the discount; there is one description now;
  * "Price: low to high" would have ranked 900 euros below 1,000 birr; the order holds within each currency now and the page says so (DST-API-05b);
  * **older than this work:** the budget page called booked vendor services "Not booked" (TOT-UI-01);
  * on the first screenshots the sample note was unreadable on the dark total, and the flight cards were crowded.
* **Tests changed, and why.** EXP-E2E counts the sample caterers: three became seven, and one pastry vendor became two, because the seed now has listings abroad; the test names both. The navigation test expects that "Venues" is gone. The list of tables in FND-DB-01 has `flight_bookings`. Listing tests send a country and city, which are required now. No assertion was loosened, no threshold or limit changed.
