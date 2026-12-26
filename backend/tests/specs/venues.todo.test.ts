import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — Venue listings, galleries, dimensions, capacity, facilities, accessibility.
 * Feature not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 */
describe('Venue listings, galleries, dimensions, capacity, facilities, accessibility — Venue & space management (org-scoped)', () => {
  it.todo("VEN-01 OWNER/MANAGER with venues:write can create a venue for their organization (201)");
  it.todo("VEN-02 STAFF (venues:read only) cannot create/update venues (403); non-member gets 404");
  it.todo("VEN-03 cannot create or update a venue in another organization by changing organizationId (IDOR)");
  it.todo("VEN-04 space dimensions validated: positive length/width/height, units normalized to metres, area computed server-side");
  it.todo("VEN-05 capacity per layout (theatre, banquet, cocktail, classroom) min ≤ max, max ≤ 100000");
  it.todo("VEN-06 facilities and accessibility features restricted to the controlled vocabulary; unknown values rejected");
  it.todo("VEN-07 gallery: ordered media, max 50 per space, cover image required before publishing");
  it.todo("VEN-09 publish requires address, at least one space, capacity, pricing rule and availability rule");
  it.todo("VEN-10 description is sanitized (no script/style/event-handler attributes survive)");
  it.todo("VEN-11 every mutation writes an audit entry with organizationId");
  it.todo("VEN-12 soft-archived venues keep existing bookings intact and disappear from search");
});
