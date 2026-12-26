import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — Business dashboards, employees and permissions.
 * Feature not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 */
describe('Business dashboards, employees and permissions — Employees', () => {
  it.todo("BIZ-01 OWNER can invite employees by email with a role; invitation token single-use and expiring");
  it.todo("BIZ-02 only members:manage (OWNER) can change roles or remove members");
  it.todo("BIZ-03 the last OWNER cannot be removed or demoted");
  it.todo("BIZ-04 removed members lose access immediately (next request → 404)");
  it.todo("BIZ-05 role changes are audited");
});

describe('Business dashboards, employees and permissions — Dashboard', () => {
  it.todo("BIZ-06 dashboard metrics (upcoming bookings, pending requests, revenue) are scoped to the organization");
  it.todo("BIZ-07 revenue metrics require finance:read");
  it.todo("BIZ-08 dashboard queries meet p95 < 300 ms on seeded data");
});
