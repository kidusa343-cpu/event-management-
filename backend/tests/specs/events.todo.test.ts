import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — Event workspaces and automatic checklists.
 * Feature not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 */
describe('Event workspaces and automatic checklists — Workspace', () => {
  it.todo("EVT-02 replaying the booking.confirmed event does not create a second workspace");
  it.todo("EVT-03 customer is workspace OWNER; collaborators can be invited with roles (EDITOR, VIEWER)");
  it.todo("EVT-05 VIEWER cannot mutate workspace data (403)");
});

describe('Event workspaces and automatic checklists — Checklist', () => {
  it.todo("EVT-06 (checklist) checklist generated from the template for the event type with due dates relative to event date");
  it.todo("EVT-07 (checklist) due dates in the past at generation are clamped to today and flagged");
  it.todo("EVT-08 (checklist) items can be completed/uncompleted; completion records actor and timestamp");
  it.todo("EVT-09 (checklist) custom items can be added; template updates do not mutate existing checklists");
  it.todo("EVT-10 (checklist) cancelling the booking archives the workspace (read-only) instead of deleting it");
});
