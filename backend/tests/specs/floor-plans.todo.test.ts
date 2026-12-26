import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — 2D/3D floor planning and seating.
 * Feature not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 */
describe('2D/3D floor planning and seating — Floor plans', () => {
  it.todo("FLP-01 floor plan document validated against schema (element types, coordinates within space dimensions)");
  it.todo("FLP-02 document size and element count capped (DoS protection)");
  it.todo("FLP-03 optimistic concurrency: saving with a stale version → 409");
  it.todo("FLP-04 version history kept; restore creates a new version");
  it.todo("FLP-05 seat count cannot exceed space capacity for the chosen layout");
  it.todo("FLP-06 seat assignments reference guests of the same event only");
  it.todo("FLP-07 a guest can be assigned to at most one seat");
  it.todo("FLP-08 3D viewer bundle is lazy-loaded and absent from other routes’ first-load JS");
});
