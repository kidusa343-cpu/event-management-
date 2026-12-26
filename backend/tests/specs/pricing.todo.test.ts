import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — Dynamic pricing and server-side quotes.
 * Feature not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 */
describe('Dynamic pricing and server-side quotes — Quote calculation', () => {
  it.todo("PRC-03 seasonal (date-range) rules with explicit priority (overlapping time bands → highest rate is implemented in Phase 1)");
  it.todo("PRC-04 minimum spend / minimum hours enforced");
  it.todo("PRC-07 quote is immutable, stored, expires after 15 minutes, bound to user, space and range");
  it.todo("PRC-09 booking with an expired or foreign quote is rejected");
  it.todo("PRC-10 currency mismatch across rules is rejected at rule creation");
});
