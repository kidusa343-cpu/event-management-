import { describe, it } from 'vitest';

/**
 * PENDING SPECIFICATION — Vendor/service marketplace and quotations.
 * Feature not implemented yet. Each it.todo is a requirement from traceability-matrix.md.
 * TDD: convert one todo at a time into a failing test (RED) before writing production code.
 * Never replace a todo with an empty or always-passing test.
 *
 * VND-03 (search by category, date availability and area) is implemented for the public Explore
 * marketplace and tested in tests/integration/vendors.test.ts (EXP-API-*) and
 * shared/tests/vendor-marketplace.test.ts (EXP-SRCH-*, EXP-AVL-01).
 */
describe('Vendor/service marketplace and quotations — Vendor marketplace', () => {
  it.todo("VND-01 VENDOR organizations can publish services with category, service area, price range");
  it.todo("VND-02 non-vendor organizations cannot publish services (403)");
  it.todo("VND-04 event owner sends a quote request to up to N vendors for a workspace");
  it.todo("VND-05 vendor sees only quote requests addressed to their organization");
  it.todo("VND-06 vendor quotation contains line items in minor units; totals computed server-side");
  it.todo("VND-07 quotation expiry; accepting an expired quotation → 409");
  it.todo("VND-08 accepting one quotation in a category can auto-decline others (configurable)");
  it.todo("VND-09 accepted quotation adds a budget line and a checklist item");
  it.todo("VND-10 concurrent accept of the same quotation is idempotent");
});
