import type { Metadata } from 'next';
import Link from 'next/link';
import type { BusinessActivity, BusinessDashboard } from '@event-platform/shared';
import { Picture } from '@/components/Picture';
import { BookingCard, Empty } from '@/components/vendor/Bits';
import { BookedValue } from '@/components/vendor/BookedValue';
import { Icon, type IconName } from '@/components/vendor/Icon';
import { plural, timeAgo, vendorLinks } from '@/lib/business';
import { getDashboard, requireBusiness } from '@/lib/business-server';
import { formatPrice } from '@/lib/vendor-format';

export const metadata: Metadata = { title: 'Overview' };

const ACTIVITY_ICON: Readonly<Record<BusinessActivity['kind'], IconName>> = { BOOKING: 'check', CANCELLATION: 'close', REQUEST: 'clock', LISTING: 'listings' };

function summary(d: BusinessDashboard): string {
  if (d.listings.active === 0) return 'Your listings will bring your first bookings here.';
  const ahead = d.bookings.upcoming === 0 ? 'Nothing is booked in the next 30 days.' : `${plural(d.bookings.upcoming, 'booking')} in the next 30 days.`;
  return d.bookings.new > 0 ? `${ahead} ${plural(d.bookings.new, 'request is', 'requests are')} waiting for your answer.` : ahead;
}

function Stat({ href, icon, label, value, hint, calling = false }: { href: string; icon: IconName; label: string; value: number; hint: string; calling?: boolean }) {
  return (
    <li className="vd-tilt" data-tilt="">
      <Link prefetch={false} href={href} className="vd-card vd-stat" data-calling={calling || undefined}>
        <span className="vd-stat__label">{label}</span>
        <span className="vd-stat__value">{value.toLocaleString('en-US')}</span>
        <span className="vd-stat__hint">{hint}</span>
        <span className="vd-seal vd-seal--small"><Icon name={icon} /></span>
      </Link>
    </li>
  );
}

/** What is left to do before the first booking can come in. It disappears once a listing is live. */
function FirstSteps({ d, canEdit }: { d: BusinessDashboard; canEdit: boolean }) {
  if (d.listings.active > 0 || !canEdit) return null;
  const steps = [
    { done: d.business.profileComplete, title: 'Introduce your business', text: 'A few lines, where you are and how to reach you.', href: vendorLinks.profile, action: 'Complete your profile' },
    { done: d.listings.drafts > 0, title: 'Add your first listing', text: 'Choose what you offer; the form asks only what fits.', href: vendorLinks.newListing, action: 'Add a listing' },
    { done: false, title: 'Publish it', text: 'A short checklist shows what customers still need to see.', href: vendorLinks.listings, action: 'Finish your draft' },
  ];
  const now = steps.findIndex((s) => !s.done);
  return (
    <section className="vd-block" aria-labelledby="first-h">
      <header className="vd-section-head"><h2 id="first-h" className="section__title section__title--small">Three steps to your first booking</h2></header>
      <ol className="vd-grid vd-grid--3 vd-steps">
        {steps.map((s, i) => (
          <li key={s.title} className="vd-card vd-step" data-done={s.done || undefined}>
            <span className="vd-step__number">{s.done ? <><Icon name="check" /><span className="visually-hidden">Done</span></> : i + 1}</span>
            <h3>{s.title}</h3>
            <p>{s.text}</p>
            {i === now && <Link prefetch={false} href={s.href} className="button button--primary button--small">{s.action}</Link>}
          </li>
        ))}
      </ol>
    </section>
  );
}

export default async function VendorDashboardPage() {
  const { business, can } = await requireBusiness(vendorLinks.dashboard);
  const d = await getDashboard(business.id);
  const now = new Date();
  const p = d.performance;
  const booked = p?.months.reduce((sum, m) => sum + m.valueMinor, 0) ?? 0;

  return (
    <div className="vd-page">
      <section className="vd-hero" aria-labelledby="overview-h">
        <Picture src={d.business.coverUrl ?? '/vendors/for-business/welcome.jpg'} alt="" sizes="(max-width: 1240px) 100vw, 1240px" priority className="vd-hero__photo" />
        <div className="vd-hero__veil" aria-hidden="true" />
        <div className="vd-hero__text">
          <p className="eyebrow eyebrow--light">Overview</p>
          <h1 id="overview-h" className="display">{d.business.name}</h1>
          <p className="vd-hero__lede">{summary(d)}</p>
          <div className="vd-hero__actions">
            {can.edit && <Link prefetch={false} href={vendorLinks.newListing} className="button button--light"><Icon name="plus" />Add a listing</Link>}
            {d.listings.active + d.listings.drafts > 0 && <Link prefetch={false} href={vendorLinks.availability} className="button button--glass"><Icon name="calendar" />Open the calendar</Link>}
          </div>
        </div>
      </section>

      <ul className="vd-grid vd-grid--4 vd-lift" aria-label="At a glance">
        <Stat href={vendorLinks.listings} icon="listings" label="Live listings" value={d.listings.active} hint={d.listings.drafts ? `${plural(d.listings.drafts, 'draft')} to finish` : 'On the marketplace now'} />
        <Stat href={vendorLinks.bucket('new')} icon="clock" label="New requests" value={d.bookings.new} hint={d.bookings.new ? 'Waiting for your answer' : 'All answered'} calling={d.bookings.new > 0} />
        <Stat href={vendorLinks.bucket('upcoming')} icon="calendar" label="Upcoming" value={d.bookings.upcoming} hint="In the next 30 days" />
        <Stat href={vendorLinks.bucket('confirmed')} icon="bookings" label="All bookings" value={d.bookings.total} hint={`${d.bookings.confirmed} ahead, ${d.bookings.completed} completed`} />
      </ul>

      <FirstSteps d={d} canEdit={can.edit} />

      {d.requests.length > 0 && (
        <section className="vd-block" aria-labelledby="requests-h">
          <header className="vd-section-head">
            <h2 id="requests-h" className="section__title section__title--small">Waiting for your answer</h2>
            <Link prefetch={false} href={vendorLinks.bucket('new')}>All requests</Link>
          </header>
          <ul className="vd-grid vd-grid--cards">{d.requests.map((b) => <li key={b.id}><BookingCard b={b} /></li>)}</ul>
        </section>
      )}

      {(d.next.length > 0 || d.listings.active > 0) && (
        <section className="vd-block" aria-labelledby="next-h">
          <header className="vd-section-head">
            <h2 id="next-h" className="section__title section__title--small">Next bookings</h2>
            {d.next.length > 0 && <Link prefetch={false} href={vendorLinks.bucket('confirmed')}>All confirmed bookings</Link>}
          </header>
          {d.next.length > 0
            ? <ul className="vd-grid vd-grid--cards">{d.next.map((b) => <li key={b.id}><BookingCard b={b} /></li>)}</ul>
            : <Empty icon="calendar" title="Your calendar is open">New bookings appear here as soon as a customer confirms one.</Empty>}
        </section>
      )}

      <div className="vd-split">
        {p && (
          <section className="vd-card vd-panel" aria-labelledby="value-h">
            <header className="vd-panel__head">
              <div>
                <h2 id="value-h" className="vd-panel__title">Booked value</h2>
                <p className="field-hint">Confirmed bookings made in the last six months{p.otherCurrencyBookings > 0 ? `, in ${p.currency}. ${plural(p.otherCurrencyBookings, 'booking')} in another currency ${p.otherCurrencyBookings === 1 ? 'is' : 'are'} not included` : ''}.</p>
              </div>
              <p className="vd-figure">{formatPrice(booked, p.currency)}</p>
            </header>
            {booked > 0 ? <BookedValue performance={p} /> : <p className="vd-panel__empty">Your first booking starts this chart.</p>}
            {(p.topListing || d.rating.average !== null) && (
              <ul className="vd-facts">
                {p.topListing && <li><Icon name="star" /><span>Most booked: <Link prefetch={false} href={vendorLinks.listing(p.topListing.id)}>{p.topListing.name}</Link>, {plural(p.topListing.bookings, 'booking')}</span></li>}
                {d.rating.average !== null && <li><Icon name="people" /><span>Rated {d.rating.average.toFixed(1)} out of 5 in {plural(d.rating.reviews, 'review')}</span></li>}
              </ul>
            )}
          </section>
        )}
        <section className="vd-card vd-panel" aria-labelledby="activity-h">
          <header className="vd-panel__head"><h2 id="activity-h" className="vd-panel__title">Recent activity</h2></header>
          {d.activity.length === 0 ? <p className="vd-panel__empty">Bookings, requests and changes to your listings will be noted here.</p> : (
            <ol className="vd-activity">
              {d.activity.map((a) => (
                <li key={a.id} data-kind={a.kind}>
                  <span className="vd-activity__icon"><Icon name={ACTIVITY_ICON[a.kind]} /></span>
                  <span className="vd-activity__text">
                    {a.href ? <Link prefetch={false} href={a.href}>{a.title}</Link> : <span>{a.title}</span>}
                    {a.detail && <span className="field-hint">{a.detail}</span>}
                  </span>
                  <time dateTime={a.at} className="field-hint">{timeAgo(a.at, now)}</time>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
