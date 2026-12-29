export const SUPPLIER_CONTACT_SELECT = { name: true, contactEmail: true, contactPhone: true, website: true };
/** The business's contact details, or null when it has not given any. Only for customers with a confirmed booking. */
export function supplierContact(org) {
    if (!org.contactEmail && !org.contactPhone && !org.website)
        return null;
    return { business: org.name, email: org.contactEmail, phone: org.contactPhone, website: org.website };
}
//# sourceMappingURL=supplier-contact.js.map