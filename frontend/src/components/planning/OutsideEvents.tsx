import Link from 'next/link';
import type { BookingDto, BookingRequestDto, Selection, VendorBookingDto } from '@event-platform/shared';
import { Picture } from '@/components/Picture';
import { WithdrawRequestButton } from '@/components/WithdrawRequestButton';
import { ImportSelectionsButton } from '@/components/workspace/StudioActions';
import { EVENT_TYPE_LABELS, formatMoney, formatRange } from '@/lib/format';
import { getBookingRequests, getBookings, getSelections, getVendorBookings } from '@/lib/server-api';
import { formatPrice } from '@/lib/vendor-format';
import { shortDate } from '@/lib/workspace-format';
import { ContactLine } from './SupplierContacts';

function VenueThumb({ venue }: { venue: Selection['venue'] }) {
  return (
    <div className="mini-card__media">
      {venue.coverImage && <Picture src={venue.coverImage.url} alt="" sizes="160px" className="mini-card__image" />}
    </div>
  );
}

function SavedVenue({ s }: { s: Selection }) {
  return (
    <li className="mini-card">
      <VenueThumb venue={s.venue} />
      <div>
        <h3 className="mini-card__title"><Link href={`/venues/${s.venue.slug}`}>{s.venue.name}</Link></h3>
        <p className="field-hint">{s.venue.city}, {s.venue.country}</p>
        <p className="status-pill status-pill--neutral">{s.list === 'MY_CHOICES' ? 'My Choices' : 'Maybe'} · no event yet · not reserved</p>
      </div>
    </li>
  );
}

function RequestCard({ r }: { r: BookingRequestDto }) {
  return (
    <li className="mini-card">
      <VenueThumb venue={r.venue} />
      <div>
        <h3 className="mini-card__title"><Link href={`/venues/${r.venue.slug}`}>{r.venue.name}</Link></h3>
        <p>{formatRange(r.startsAt, r.endsAt, r.timezone)} · {r.guestCount} guests · {EVENT_TYPE_LABELS[r.eventType]}</p>
        <p className="field-hint">Quoted total {formatMoney(r.quote.totalMinor, r.quote.currency)} (deposit {formatMoney(r.quote.depositMinor, r.quote.currency)})</p>
        {r.status === 'PENDING' && (
          <>
            <p className="status-pill status-pill--pending">Booking requested · awaiting the venue · not secured</p>
            <WithdrawRequestButton id={r.id} />
          </>
        )}
        {r.status === 'DECLINED' && <p className="status-pill status-pill--declined">Declined{r.declineReason ? ` — ${r.declineReason}` : ''}</p>}
        {r.status === 'WITHDRAWN' && <p className="status-pill status-pill--neutral">Withdrawn</p>}
      </div>
    </li>
  );
}

/** Only a cancellation by the business comes with a reason for the customer. */
const cancelledWords = (reason: string | null | undefined) => (reason ? `Cancelled by the business: ${reason}` : 'Cancelled · the date is free again');

function BookingCard({ b }: { b: BookingDto }) {
  return (
    <li className={b.status === 'CONFIRMED' ? 'mini-card mini-card--confirmed' : 'mini-card'}>
      <VenueThumb venue={b.venue} />
      <div>
        <h3 className="mini-card__title">{b.venue.name}</h3>
        <p>{formatRange(b.startsAt, b.endsAt, b.timezone)} · {b.guestCount} guests</p>
        {b.status === 'CONFIRMED'
          ? <p className="status-pill status-pill--confirmed">Confirmed · date secured</p>
          : <p className="status-pill status-pill--neutral">{cancelledWords(b.cancelReason)}</p>}
        <p className="field-hint">Total {formatMoney(b.totalMinor, b.currency)} · deposit {formatMoney(b.depositMinor, b.currency)}</p>
        {b.status === 'CONFIRMED' && <ContactLine contact={b.contact} />}
        {b.eventId && b.status === 'CONFIRMED' && <Link className="button button--primary button--small" href={`/events/${b.eventId}`}>Open event workspace</Link>}
      </div>
    </li>
  );
}

function VendorBookingCard({ b }: { b: VendorBookingDto }) {
  const days = b.startDate === b.endDate ? shortDate(b.startDate) : `${shortDate(b.startDate)} – ${shortDate(b.endDate)}`;
  return (
    <li className={b.status === 'CONFIRMED' ? 'mini-card mini-card--confirmed' : 'mini-card'}>
      <div>
        <h3 className="mini-card__title"><Link href={`/vendors/${b.vendor.slug}/${b.option.slug}`}>{b.option.name}</Link></h3>
        <p>{b.vendor.name} · {b.packageName} · {days}</p>
        {b.status === 'CONFIRMED'
          ? <p className="status-pill status-pill--confirmed">Confirmed · date secured</p>
          : <p className="status-pill status-pill--neutral">{cancelledWords(b.cancelReason)}</p>}
        <p className="field-hint">Total {formatPrice(b.totalMinor, b.currency)}</p>
        {b.status === 'CONFIRMED' && <ContactLine contact={b.contact} />}
      </div>
    </li>
  );
}

/**
 * What the customer saved, requested or booked without an event. It is kept apart from every event's
 * plan and never counted in a total; saved venues can be brought into the event being viewed.
 */
export async function OutsideEvents({ plannedHrefs = [], inEvent = false }: { plannedHrefs?: readonly (string | null)[]; inEvent?: boolean }) {
  const [selections, requests, bookings, vendorBookings] = await Promise.all([getSelections(), getBookingRequests(), getBookings(), getVendorBookings()]);
  const planned = new Set(plannedHrefs);
  const saved = selections.filter((s) => !planned.has(`/venues/${s.venue.slug}`));
  const pending = requests.filter((r) => r.status === 'PENDING');
  const closed = requests.filter((r) => r.status === 'DECLINED' || r.status === 'WITHDRAWN');
  const loose = bookings.filter((b) => b.workspaceId === null);
  const confirmed = loose.filter((b) => b.status === 'CONFIRMED');
  const cancelled = loose.filter((b) => b.status === 'CANCELLED');
  const looseVendors = vendorBookings.filter((b) => b.planItemId === null);
  const vendors = looseVendors.filter((b) => b.status === 'CONFIRMED');
  const cancelledVendors = looseVendors.filter((b) => b.status === 'CANCELLED');
  const past = closed.length + cancelled.length + cancelledVendors.length;
  if (saved.length + pending.length + confirmed.length + vendors.length + past === 0) return null;

  return (
    <section className="plan-outside" aria-labelledby="outside-h" data-testid="outside-events">
      <header className="ws-head">
        <div>
          <h2 id="outside-h">Not in an event</h2>
          <p>Saved, requested or booked without choosing an event. Nothing here counts toward an event’s total, and only confirmed bookings secure a date.</p>
        </div>
        {inEvent && saved.length > 0 && <div className="ws-head__actions"><ImportSelectionsButton /></div>}
      </header>
      <div className="planning-grid">
        {saved.length > 0 && (
          <section aria-labelledby="saved-h" className="planning-col">
            <h2 id="saved-h" className="section__title section__title--small">Saved venues <span className="count">{saved.length}</span></h2>
            <ul className="mini-list">{saved.map((s) => <SavedVenue key={s.venue.id} s={s} />)}</ul>
          </section>
        )}
        {pending.length > 0 && (
          <section aria-labelledby="requested-h" className="planning-col">
            <h2 id="requested-h" className="section__title section__title--small">Booking requested <span className="count">{pending.length}</span></h2>
            <ul className="mini-list">{pending.map((r) => <RequestCard key={r.id} r={r} />)}</ul>
          </section>
        )}
        {confirmed.length + vendors.length > 0 && (
          <section aria-labelledby="confirmed-h" className="planning-col">
            <h2 id="confirmed-h" className="section__title section__title--small">Confirmed bookings <span className="count">{confirmed.length + vendors.length}</span></h2>
            <ul className="mini-list">
              {confirmed.map((b) => <BookingCard key={b.id} b={b} />)}
              {vendors.map((b) => <VendorBookingCard key={b.id} b={b} />)}
            </ul>
          </section>
        )}
      </div>
      {past > 0 && (
        <details className="ws-more">
          <summary>Past requests and cancelled bookings ({past})</summary>
          <ul className="mini-list">
            {closed.map((r) => <RequestCard key={r.id} r={r} />)}
            {cancelled.map((b) => <BookingCard key={b.id} b={b} />)}
            {cancelledVendors.map((b) => <VendorBookingCard key={b.id} b={b} />)}
          </ul>
        </details>
      )}
    </section>
  );
}
