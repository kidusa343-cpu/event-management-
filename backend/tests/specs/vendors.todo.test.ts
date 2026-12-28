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
 * VND-01 (a business publishes its services with category, areas and prices) is implemented by the vendor
 * website and tested in tests/integration/business.test.ts (BUS-03a, BUS-03c).
 * VND-02 (only VENDOR organizations may publish services) was replaced by the brief of 2026-12-27: one
 * business may offer any of the ten categories, a venue included. Access is per organization (BUS-01a..d).
 */
describe('Vendor/service marketplace and quotations — Vendor marketplace', () => {
  it.todo("VND-04 event owner sends a quote request to up to N vendors for a workspace");
  it.todo("VND-05 vendor sees only quote requests addressed to their organization");
  it.todo("VND-06 vendor quotation contains line items in minor units; totals computed server-side");
  it.todo("VND-07 quotation expiry; accepting an expired quotation → 409");
  it.todo("VND-08 accepting one quotation in a category can auto-decline others (configurable)");
  it.todo("VND-09 accepted quotation adds a budget line and a checklist item");
  it.todo("VND-10 concurrent accept of the same quotation is idempotent");
});
