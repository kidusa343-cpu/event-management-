import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { hasPermission } from '@event-platform/shared';
import { ManageRequestActions } from '@/components/ManageRequestActions';
import { SupplierAvailability } from '@/components/SupplierAvailability';
import { EVENT_TYPE_LABELS, formatMoney, formatRange } from '@/lib/format';
import { getCurrentUser, getOrganizations, getOrgBookingRequests, getSupplierAvailability } from '@/lib/server-api';
import '@/styles/planning.css';

export const metadata: Metadata = { title: 'Manage bookings & availability' };

const STATUS_LABEL = { PENDING: 'Awaiting your response', ACCEPTED: 'Confirmed', DECLINED: 'Declined', WITHDRAWN: 'Withdrawn by customer' } as const;

export default async function ManagePage() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) redirect('/login?next=%2Fmanage');
  const all = await getOrganizations();
  const orgs = all.filter((o) => o.kind === 'VENUE_OPERATOR' && hasPermission(o.myRole, 'bookings:read'));
  const inboxes = await Promise.all(orgs.map(async (o) => ({ org: o, requests: await getOrgBookingRequests(o.id) })));
  const suppliers = all.filter((o) => (o.kind === 'VENUE_OPERATOR' || o.kind === 'VENDOR') && hasPermission(o.myRole, 'venues:read'));
  const calendars = await Promise.all(suppliers.map(async (o) => ({ org: o, listings: await getSupplierAvailability(o.id) })));

  return (
    <div className="container section">
      <header className="section__header">
        <p className="eyebrow">Supplier management</p>
        <h1 className="display display--dark">Bookings & availability</h1>
        <p className="field-hint">
          Customers book the dates and periods you leave open, and each booking is confirmed at once — the same date and period can never be booked twice.
          Block dates you are not available and choose which periods you offer.
        </p>
      </header>

      {calendars.map(({ org, listings }) => (
        <section key={`av-${org.id}`} aria-labelledby={`av-${org.id}`} className="section">
          <h2 id={`av-${org.id}`} className="section__title section__title--small">Availability · {org.name}</h2>
          {listings.length === 0 ? <p className="empty">No listings yet.</p> : (
            <ul className="mini-list">
              {listings.map((l) => <SupplierAvailability key={l.id} orgId={org.id} listing={l} canEdit={hasPermission(org.myRole, 'venues:write')} />)}
            </ul>
          )}
        </section>
      ))}
      {inboxes.length === 0 && calendars.length === 0 && <p className="empty">You are not a member of any venue or vendor organization.</p>}
      {inboxes.map(({ org, requests }) => (
        <section key={org.id} aria-labelledby={`org-${org.id}`} className="section">
          <h2 id={`org-${org.id}`} className="section__title section__title--small">Venue bookings · {org.name}</h2>
          {requests.length === 0 ? (
            <p className="empty">No bookings yet.</p>
          ) : (
            <ul className="mini-list">
              {requests.map((r) => (
                <li key={r.id} className="mini-card mini-card--wide">
                  <div>
                    <h3 className="mini-card__title">{r.venue.name}</h3>
                    <p>{formatRange(r.startsAt, r.endsAt, r.timezone)} · {r.guestCount} guests · {EVENT_TYPE_LABELS[r.eventType]}</p>
                    <p className="field-hint">
                      {r.customer ? `${r.customer.displayName} · ${r.customer.email}` : ''} · Total {formatMoney(r.quote.totalMinor, r.quote.currency)}
                    </p>
                    {r.notes && <p className="quote-note">“{r.notes}”</p>}
                    <p className={`status-pill status-pill--${r.status === 'ACCEPTED' ? 'confirmed' : r.status === 'PENDING' ? 'pending' : 'neutral'}`}>{STATUS_LABEL[r.status]}</p>
                  </div>
                  {hasPermission(org.myRole, 'bookings:respond') && <ManageRequestActions orgId={org.id} requestId={r.id} status={r.status} />}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
