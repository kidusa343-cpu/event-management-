import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — Administration and moderation.
 * Feature not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 */
describe('Administration and moderation — Admin', () => {
  it.todo("ADM-02 admin can suspend/reactivate users; suspension revokes sessions immediately");
  it.todo("ADM-03 admin can unpublish venues/services that violate policy with a recorded reason");
  it.todo("ADM-04 admin actions require recent re-authentication (step-up)");
  it.todo("ADM-05 all admin actions are audited with actor and reason");
  it.todo("ADM-06 admins cannot read private messages without a recorded legal/support reason");
  it.todo("ADM-07 admin user search is paginated and never returns password hashes or tokens");
});
