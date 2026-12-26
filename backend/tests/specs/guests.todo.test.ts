import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — Guests, invitations, schedules and seating assignments.
 * Feature not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 */
describe('Guests, invitations, schedules and seating assignments — Guests & invitations', () => {
  it.todo("GST-01 add/import guests (CSV up to 5000 rows) with validation report per row");
  it.todo("GST-02 duplicate guest emails within an event are merged/rejected");
  it.todo("GST-03 invitation token is random, hashed at rest, single RSVP per guest (updates allowed until deadline)");
  it.todo("GST-04 RSVP endpoint is public but rate limited and reveals only the invited guest’s data");
  it.todo("GST-05 RSVP after deadline → 409");
  it.todo("GST-06 plus-one limits enforced");
  it.todo("GST-07 guest PII visible only to workspace collaborators");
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
