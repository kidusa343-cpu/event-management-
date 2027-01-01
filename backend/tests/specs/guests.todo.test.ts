import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — Guests, invitations, schedules and seating assignments.
 * What is left here is not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 *
 * Implemented with the invitations and tested in tests/integration/rsvp.test.ts: GST-04 (RSVP-API-01, 06, 09),
 * GST-05 (RSVP-API-07; the deadline is the end of the event), GST-06 (RSVP-API-04), GST-07 (RSVP-API-01, and
 * WS-GUEST-05 in workspace-organize.test.ts). GST-03 is done (RSVP-API-03, 12) except that the keys are not
 * hashed: the planner copies a guest's link again whenever needed (security.md §6f).
 */
describe('Guests, invitations, schedules and seating assignments — Guests & invitations', () => {
  it.todo("GST-01 add/import guests (CSV up to 5000 rows) with validation report per row");
  it.todo("GST-02 duplicate guest emails within an event are merged/rejected");
  it.todo("GST-08 bulk invitation sending is queued and idempotent per guest");
  it.todo("GST-09 unsubscribe/opt-out respected for reminders");
  it.todo("GST-10 guest deletion removes seat assignments");
});

describe('Guests, invitations, schedules and seating assignments — Schedules', () => {
  it.todo("SCH-01 schedule items must fall within the booked period (TimeRange.contains)");
  it.todo("SCH-02 overlapping schedule items in the same space are flagged");
  it.todo("SCH-03 schedule shared read-only with vendors assigned to the event");
  it.todo("SCH-04 schedule changes notify assigned vendors");
});
