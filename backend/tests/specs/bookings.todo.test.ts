import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — Booking requests, confirmations, cancellations and double-booking prevention.
 * Feature not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 */
describe('Booking requests, confirmations, cancellations and double-booking prevention — Booking request lifecycle', () => {
  it.todo("BKG-06 pending requests expire automatically; expired holds are released");
});

describe('Booking requests, confirmations, cancellations and double-booking prevention — Confirmation (venue side)', () => {
  it.todo("BKG-09 (scale) 50 concurrent confirmations of overlapping slots → exactly 1 CONFIRMED, 49 × 409 (6-way concurrency is covered by the Phase 1 integration test)");
  it.todo("BKG-12 confirmation also generates the checklist and an outbox event in the same transaction (booking + event workspace implemented in Phase 1)");
});

describe('Booking requests, confirmations, cancellations and double-booking prevention — Cancellation', () => {
  it.todo("BKG-14 cancellation policy computes refund amount server-side by time-to-event bands");
  it.todo("BKG-15 cancelling releases the reservation so the slot becomes bookable again");
  it.todo("BKG-16 double cancellation is idempotent (second call returns current state, no second refund)");
});
