import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { bookingSourceSchema } from '@event-platform/shared';
import { AnswerRequest } from '@/components/vendor/AnswerRequest';
import { CardPhoto, DateLeaf, PageHead, StatusPill } from '@/components/vendor/Bits';
import { CancelBooking } from '@/components/vendor/CancelBooking';
import { Icon } from '@/components/vendor/Icon';
import { BOOKING_STATUS, categoryName, vendorLinks } from '@/lib/business';
import { getBusinessBooking, requireBusiness } from '@/lib/business-server';
import { EVENT_TYPE_LABELS } from '@/lib/format';
import { formatPrice } from '@/lib/vendor-format';

export const metadata: Metadata = { title: 'Booking' };

const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });

export default async function VendorBookingPage({ params }: { params: Promise<{ source: string; id: string }> }) {
  const { source: raw, id } = await params;
  const source = bookingSourceSchema.safeParse(raw.toUpperCase());
  if (!source.success) notFound();
  const { business, can } = await requireBusiness(`/vendor/bookings/${encodeURIComponent(raw)}/${encodeURIComponent(id)}`);
  const b = await getBusinessBooking(business.id, source.data, id);
  const status = BOOKING_STATUS[b.status];
  const what = b.option?.name ?? b.listing.name;
  const facts = [
    b.packageName ? { label: 'Package', value: b.packageName } : null,
    b.hours ? { label: 'Hours', value: b.hours } : null,
    ...b.quantities.map((q) => ({ label: q.label, value: q.value.toLocaleString('en-US') })),
    b.eventType ? { label: 'Event', value: EVENT_TYPE_LABELS[b.eventType] } : null,
  ].filter((f) => f !== null);
  const answers = b.actions.includes('ACCEPT') || b.actions.includes('DECLINE');

  return (
    <div className="vd-page">
      <PageHead eyebrow={`Booking ${b.reference}`} title={what} back={{ href: vendorLinks.bucket(b.status === 'PENDING' ? 'new' : b.status === 'CONFIRMED' ? 'confirmed' : b.status === 'COMPLETED' ? 'completed' : 'cancelled'), label: 'Your bookings' }}>
        <StatusPill tone={status.tone}>{status.label}</StatusPill>
      </PageHead>

      {b.cancelledAt && (
        <p className="notice">
          {b.status === 'DECLINED' ? 'You declined this request' : b.status === 'WITHDRAWN' ? 'The customer withdrew this request' : b.cancelledBy === 'BUSINESS' ? 'Your business cancelled this booking' : 'The customer cancelled this booking'} on {day.format(new Date(b.cancelledAt))}.
          {b.cancelReason ? ` “${b.cancelReason}”` : ''} The date is free again.
        </p>
      )}

      <div className="vd-duo vd-duo--wide">
        <section className="vd-card vd-ticket" aria-label="What was booked">
          <span className="vd-card__media vd-card__media--wide"><CardPhoto image={b.image} name={what} priority sizes="(max-width: 900px) 100vw, 60vw" /><span className="vd-card__shade" aria-hidden="true" /></span>
          <DateLeaf date={b.startDate} />
          <div className="vd-ticket__body">
            <p className="vd-label">{categoryName(b.listing.category)}</p>
            <h2 className="vd-ticket__when">{b.when}</h2>
            {b.option && <p>{[b.listing.name, b.option.subtitle].filter(Boolean).join(' · ')}</p>}
            {facts.length > 0 && <dl className="vd-tiles">{facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>}
            {b.notes && <blockquote className="vd-quote"><p>{b.notes}</p><footer>From the customer</footer></blockquote>}
            <div className="inline-actions">
              <Link prefetch={false} href={vendorLinks.calendar(b.listing.id, undefined, b.startDate.slice(0, 7))} className="button button--ghost button--small"><Icon name="calendar" />See it on the calendar</Link>
              <Link prefetch={false} href={vendorLinks.listing(b.listing.id)} className="button button--ghost button--small"><Icon name="listings" />Open the listing</Link>
            </div>
          </div>
        </section>

        <div className="vd-stack">
          {(b.status === 'PENDING' || b.actions.includes('CANCEL')) && can.respond && (
            <section className="vd-card vd-panel" aria-labelledby="answer-h">
              <h2 id="answer-h" className="vd-panel__title">{b.status === 'PENDING' ? 'Your answer' : 'If something changes'}</h2>
              {answers && <AnswerRequest requestId={b.id} customer={b.customer.name} canAccept={b.actions.includes('ACCEPT')} />}
              {b.actions.includes('CANCEL') && b.source !== 'REQUEST' && <CancelBooking source={b.source} id={b.id} what={what} customer={b.customer.name} />}
            </section>
          )}
          <section className="vd-card vd-panel" aria-labelledby="price-h">
            <h2 id="price-h" className="vd-panel__title">Price</h2>
            <ul className="vd-lines">
              {b.lines.map((l, i) => <li key={i}><span>{l.label}{l.detail && <span className="field-hint">{l.detail}</span>}</span><span>{formatPrice(l.amountMinor, b.currency)}</span></li>)}
              <li className="vd-lines__total"><span>Total</span><strong>{formatPrice(b.totalMinor, b.currency)}</strong></li>
              {b.depositMinor !== null && b.depositMinor > 0 && <li><span>Of which deposit</span><span>{formatPrice(b.depositMinor, b.currency)}</span></li>}
            </ul>
            {b.includes.length > 0 && (
              <div className="vd-included">
                <h3 className="vd-label">What the price includes</h3>
                <ul>{b.includes.map((x, i) => <li key={i}><Icon name="check" />{x}</li>)}</ul>
              </div>
            )}
            <p className="field-hint">As agreed when it was {b.source === 'REQUEST' ? 'requested' : 'booked'}. Later changes to your listing do not affect it.</p>
          </section>
          <section className="vd-card vd-panel" aria-labelledby="customer-h">
            <h2 id="customer-h" className="vd-panel__title">{b.customer.name}</h2>
            <p><a href={`mailto:${b.customer.email}?subject=${encodeURIComponent(`Your booking ${b.reference}`)}`} className="vd-mail"><Icon name="mail" />{b.customer.email}</a></p>
            <p className="field-hint">{b.source === 'REQUEST' ? 'Asked' : 'Booked'} on {day.format(new Date(b.createdAt))}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
