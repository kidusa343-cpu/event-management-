import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — Venue listings, galleries, dimensions, capacity, facilities, accessibility.
 * What is left here is not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 *
 * Implemented by the vendor website and tested in tests/integration/business.test.ts: VEN-01 (BUS-03d),
 * VEN-02 (BUS-01a, BUS-01c), VEN-03 (BUS-01b), VEN-09 (BUS-03d; spaces are optional, because a venue is booked
 * as a whole), VEN-11 (BUS-03l), VEN-12 (BUS-03e, BUS-03g: unpublished instead of archived).
 * VEN-07 is done for a listing's own gallery (ordered, cover first, needed to publish: BUS-03c, BUS-04c), not per space.
 */
describe('Venue listings, galleries, dimensions, capacity, facilities, accessibility — Venue & space management (org-scoped)', () => {
  it.todo("VEN-04 space dimensions validated: positive length/width/height, units normalized to metres, area computed server-side");
  it.todo("VEN-05 capacity per layout (theatre, banquet, cocktail, classroom) min ≤ max, max ≤ 100000");
  it.todo("VEN-06 facilities and accessibility features restricted to the controlled vocabulary; unknown values rejected");
  it.todo("VEN-07 gallery: ordered media, max 50 per space, cover image required before publishing");
  it.todo("VEN-10 description is sanitized (no script/style/event-handler attributes survive)");
});
