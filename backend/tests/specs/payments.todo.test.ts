import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — Payments, ledger, budgets and financial tracking.
 * Feature not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 */
describe('Payments, ledger, budgets and financial tracking — Payments & webhooks', () => {
  it.todo("PAY-01 payment intent amount and currency come from server records only");
  it.todo("PAY-02 SEC-PAY webhook with invalid signature → 400, no state change");
  it.todo("PAY-03 SEC-PAY webhook outside timestamp tolerance (5 min) rejected");
  it.todo("PAY-04 SEC-PAY duplicate provider event id is a no-op (unique constraint)");
  it.todo("PAY-05 amount/currency mismatch is flagged and does not mark the booking paid");
  it.todo("PAY-06 client redirect “success” never marks a payment as succeeded");
  it.todo("PAY-07 deposit + balance schedule allocates exactly (Money.allocate)");
});

describe('Payments, ledger, budgets and financial tracking — Ledger', () => {
  it.todo("PAY-08 every money movement writes balanced double-entry ledger lines (sum = 0)");
  it.todo("PAY-09 ledger rows cannot be updated or deleted (DB trigger)");
  it.todo("PAY-10 refunds cannot exceed captured amount under concurrent refund requests");
  it.todo("PAY-11 finance:read required for organization financial reports; STAFF → 403");
  it.todo("PAY-12 payouts reconcile with provider reports; discrepancies raise alerts");
});

describe('Payments, ledger, budgets and financial tracking — Budgets', () => {
  it.todo("BUD-01 event budget with categories; planned vs committed vs paid computed server-side");
  it.todo("BUD-02 accepted quotations and bookings create committed lines automatically");
  it.todo("BUD-03 budget in a single currency; mismatched currency lines rejected");
  it.todo("BUD-04 only workspace OWNER/EDITOR can edit the budget");
  it.todo("BUD-05 over-budget warning when committed > planned");
});
