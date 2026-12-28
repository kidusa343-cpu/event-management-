import type { SupplierContact } from '@event-platform/shared';

export const SUPPLIER_CONTACT_SELECT = { name: true, contactEmail: true, contactPhone: true, website: true } as const;

/** The business's contact details, or null when it has not given any. Only for customers with a confirmed booking. */
export function supplierContact(org: { name: string; contactEmail: string | null; contactPhone: string | null; website: string | null }): SupplierContact | null {
  if (!org.contactEmail && !org.contactPhone && !org.website) return null;
  return { business: org.name, email: org.contactEmail, phone: org.contactPhone, website: org.website };
}
