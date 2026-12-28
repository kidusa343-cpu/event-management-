import type { SupplierContact } from '@event-platform/shared';
import { getBookings, getVendorBookings } from '@/lib/server-api';

const has = (c: SupplierContact | null | undefined): c is SupplierContact => !!c && (c.email !== null || c.phone !== null || c.website !== null);

/** How to reach the business behind a confirmed booking. Shows nothing while it has left no details. */
export function ContactLine({ contact }: { contact: SupplierContact | null | undefined }) {
  if (!has(contact)) return null;
  return (
    <p className="field-hint supplier-contact">
      <span>Reach {contact.business}:</span>
      {contact.phone && <a href={`tel:${contact.phone.replace(/[^+\d]/g, '')}`}>{contact.phone}</a>}
      {contact.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}
      {contact.website && <a href={contact.website} target="_blank" rel="noopener noreferrer nofollow">Website</a>}
    </p>
  );
}

/** The suppliers booked for one event, with how to reach each. Nothing is shown before a booking is confirmed. */
export async function SupplierContacts({ workspaceId }: { workspaceId: string }) {
  const [venues, vendors] = await Promise.all([getBookings(), getVendorBookings()]);
  const booked = [
    ...venues.filter((b) => b.workspaceId === workspaceId && b.status === 'CONFIRMED').map((b) => ({ id: b.id, what: b.venue.name, contact: b.contact })),
    ...vendors.filter((b) => b.workspaceId === workspaceId && b.status === 'CONFIRMED').map((b) => ({ id: b.id, what: `${b.option.name}, ${b.vendor.name}`, contact: b.contact })),
  ].filter((b) => has(b.contact));
  if (booked.length === 0) return null;
  return (
    <section aria-labelledby="reach-h" className="ws-card" data-testid="supplier-contacts">
      <h2 id="reach-h" className="ws-card__title">Your booked suppliers</h2>
      <ul className="supplier-contacts">
        {booked.map((b) => <li key={b.id}><strong>{b.what}</strong><ContactLine contact={b.contact} /></li>)}
      </ul>
    </section>
  );
}
