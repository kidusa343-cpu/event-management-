import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — Venue discovery, search and filtering.
 * Feature not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 */
describe('Venue discovery, search and filtering — Public discovery', () => {
  it.todo("SRCH-01 filters by capacity range, facilities (all-of) and accessibility features");
  it.todo("SRCH-02 filters by location radius using geo index; results ordered by distance when requested");
  it.todo("SRCH-03 date/time availability filter excludes spaces with overlapping CONFIRMED or unexpired HOLD reservations");
  it.todo("SRCH-04 adjacent reservations ([10:00,12:00) vs [12:00,14:00)) do not exclude a space");
  it.todo("SRCH-07 price-band filter uses server-computed indicative price, not stored client values");
  it.todo("SRCH-08 query plan for the canonical search uses indexes (no Seq Scan on spaces with 100k rows)");
});
