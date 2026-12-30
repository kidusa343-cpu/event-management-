import { MarketLink as Link } from '@/components/market/MarketLink';
import { Suspense } from 'react';
import type { SelectionList, VenueDetail } from '@event-platform/shared';
import { BookingPanel, type Viewer } from '@/components/BookingPanel';
import { AddToWorkspace } from '@/components/workspace/AddToWorkspace';
import { Reveal } from '@/components/Reveal';
import { SelectionButtons } from '@/components/SelectionButtons';
import { VenueGallery } from '@/components/VenueGallery';
import {
  CATEGORY_LABELS,
  DAY_NAMES,
  EVENT_TYPE_LABELS,
  formatBasisPoints,
  formatDurationLong,
  formatMinuteOfDay,
  formatMoney,
  formatRating,
} from '@/lib/format';
import { emailIsOff } from '@/lib/email';
import { marketLinks } from '@/lib/market-links';
import { getCurrentUser, getSelections } from '@/lib/server-api';

const SETTING_LABEL = { INDOOR: 'Indoor', OUTDOOR: 'Outdoor', INDOOR_OUTDOOR: 'Indoor & outdoor' } as const;
const days = (list: number[]) => (list.length === 7 ? 'Every day' : list.map((d) => DAY_NAMES[d]!.slice(0, 3)).join(', '));

/** A venue's page: gallery, details, pricing, capacity and rules, with choosing and booking at the side. */
export async function VenueView({ venue, base = '' }: { venue: VenueDetail; base?: string }) {
  const links = marketLinks(base);
  const user = await getCurrentUser().catch(() => null);
  let selection: SelectionList | null = null;
  if (user && !links.inWorkspace) selection = (await getSelections().catch(() => [])).find((s) => s.venue.id === venue.id)?.list ?? null;
  const viewer: Viewer = !user ? 'anonymous' : user.emailVerified || emailIsOff() ? 'verified' : 'unverified';
  const { pricing, policy } = venue;

  return (
    <article className="venue">
      <div className="container venue__top">
        <nav aria-label="Breadcrumb" className="breadcrumb">
          {links.inWorkspace && <><Link href={links.explore}>Explore</Link> <span aria-hidden="true">/</span>{' '}</>}<Link href={links.venues}>Venues</Link> <span aria-hidden="true">/</span> <span>{venue.name}</span>
        </nav>
        <header className="venue__header">
          <p className="eyebrow">{CATEGORY_LABELS[venue.category]} · {SETTING_LABEL[venue.setting]}</p>
          <h1 className="display display--dark">{venue.name}</h1>
          <p className="venue__tagline">{venue.tagline}</p>
          <p className="venue__facts">
            <span>{venue.address}, {venue.city}, {venue.region}, {venue.country}</span>
            <span>Up to {venue.maxCapacity} guests</span>
            <span>{formatRating(venue.ratingAverage, venue.reviewCount)}</span>
          </p>
        </header>
        <VenueGallery images={venue.images} name={venue.name} />
      </div>

      <div className="container venue__layout">
        <div className="venue__content">
          <Reveal aria-labelledby="about-h">
            <h2 id="about-h" className="section__title section__title--small">About the venue</h2>
            <p className="prose">{venue.description}</p>
            <p className="field-hint">Suited to: {venue.eventTypes.map((t) => EVENT_TYPE_LABELS[t]).join(', ')}</p>
          </Reveal>

          <Reveal aria-labelledby="pricing-h">
            <h2 id="pricing-h" className="section__title section__title--small">Pricing, explained</h2>
            <p className="prose">
              Base rate <strong>{formatMoney(pricing.hourlyRateMinor, pricing.currency)} per hour</strong>. Each period (Morning, Lunch, Dinner or Full Day) is priced from it for the hours that period covers.
            </p>
            {pricing.rules.length > 0 && (
              <div className="table-fit">
                <table className="data-table data-table--stack">
                  <caption>Time-based rates (local time)</caption>
                  <thead><tr><th scope="col">Rule</th><th scope="col">Days</th><th scope="col">Hours</th><th scope="col">Rate</th></tr></thead>
                  <tbody>
                    {pricing.rules.map((r, i) => (
                      <tr key={`${r.label}-${i}`}>
                        <td data-title="">{r.label}</td>
                        <td data-label="Days">{days(r.daysOfWeek)}</td>
                        <td data-label="Hours">{formatMinuteOfDay(r.startMinute)}–{formatMinuteOfDay(r.endMinute)}</td>
                        <td data-label="Rate">{formatBasisPoints(r.rateBasisPoints)} of base</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <ul className="list">
              {pricing.fees.map((f) => (
                <li key={f.label}>{f.label}: {f.kind === 'FIXED' ? formatMoney(f.amountMinor, pricing.currency) : `${formatBasisPoints(f.basisPoints)} of rental`}</li>
              ))}
              {pricing.taxBasisPoints > 0 && <li>Tax: {formatBasisPoints(pricing.taxBasisPoints)} of rental and fees</li>}
              <li>Deposit on confirmation: {formatBasisPoints(pricing.depositBasisPoints)} of the total</li>
            </ul>
            <p className="field-hint">The exact price is always calculated by our server for your chosen date and period.</p>
          </Reveal>

          <Reveal aria-labelledby="capacity-h">
            <h2 id="capacity-h" className="section__title section__title--small">Spaces & capacity</h2>
            <div className="table-fit">
              <table className="data-table data-table--stack">
                <caption>Capacity by arrangement</caption>
                <thead>
                  <tr><th scope="col">Space</th><th scope="col">Setting</th><th scope="col">Size</th><th scope="col">Standing</th><th scope="col">Banquet</th><th scope="col">Theatre</th><th scope="col">Classroom</th><th scope="col">Cocktail</th></tr>
                </thead>
                <tbody>
                  {venue.spaces.map((s) => (
                    <tr key={s.id}>
                      <th scope="row" data-title="">{s.name}</th>
                      <td data-label="Setting">{s.setting === 'INDOOR' ? 'Indoor' : 'Outdoor'}</td>
                      <td data-label="Size">
                        {s.areaSqm} m²
                        {s.lengthM && s.widthM ? ` · ${s.lengthM} × ${s.widthM} m` : ''}
                        {s.ceilingHeightM ? ` · ${s.ceilingHeightM} m ceiling` : ''}
                      </td>
                      {(['standing', 'banquet', 'theatre', 'classroom', 'cocktail'] as const).map((k) => <td key={k} data-label={`${k.charAt(0).toUpperCase()}${k.slice(1)}`}>{s.capacities[k] ?? '—'}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="field-hint">Maximum capacity for any booking: {venue.maxCapacity} guests.</p>
          </Reveal>

          <Reveal aria-labelledby="facilities-h" className="split">
            <div>
              <h2 id="facilities-h" className="section__title section__title--small">Facilities</h2>
              <ul className="list list--columns">{venue.facilities.map((f) => <li key={f}>{f}</li>)}</ul>
            </div>
            <div>
              <h2 className="section__title section__title--small">Accessibility</h2>
              <ul className="list">{venue.accessibility.map((f) => <li key={f}>{f}</li>)}</ul>
              <h2 className="section__title section__title--small">Parking</h2>
              <p>{venue.parking.available ? `Available${venue.parking.spaces ? ` · ${venue.parking.spaces} spaces` : ''}` : 'No on-site parking'}. {venue.parking.details}</p>
            </div>
          </Reveal>

          <Reveal aria-labelledby="availability-h">
            <h2 id="availability-h" className="section__title section__title--small">Availability & booking rules</h2>
            <table className="data-table">
              <caption>Opening hours (local time, {venue.timezone})</caption>
              <tbody>
                {DAY_NAMES.map((name, d) => {
                  const windows = venue.openingHours.filter((o) => o.dayOfWeek === d);
                  return (
                    <tr key={name}>
                      <th scope="row">{name}</th>
                      <td>{windows.length ? windows.map((w) => `${formatMinuteOfDay(w.openMinute)} – ${formatMinuteOfDay(w.closeMinute)}`).join(', ') : 'Closed'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <ul className="list">
              <li>Booked by period: Morning, Lunch, Dinner or Full Day — choose a date to see which are free</li>
              <li>At least {formatDurationLong(policy.leadTimeMinutes)} notice; up to {policy.horizonDays} days ahead</li>
              <li>Booking confirms the period at once; no one else can book it after you</li>
            </ul>
          </Reveal>

          <Reveal aria-labelledby="conditions-h">
            <h2 id="conditions-h" className="section__title section__title--small">Booking conditions</h2>
            <ul className="list">{venue.bookingConditions.map((c) => <li key={c}>{c}</li>)}</ul>
            <p><strong>Cancellation:</strong> {venue.cancellationPolicy}</p>
          </Reveal>

          <Reveal aria-labelledby="reviews-h">
            <h2 id="reviews-h" className="section__title section__title--small">Reviews</h2>
            {venue.reviews.length === 0 ? (
              <p>No reviews yet.</p>
            ) : (
              <ul className="reviews">
                {venue.reviews.map((r) => (
                  <li key={r.id} className="review">
                    <p className="review__rating" aria-label={`${r.rating} out of 5`}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</p>
                    <h3 className="review__title">{r.title}</h3>
                    <p>{r.body}</p>
                    <p className="field-hint">
                      {r.authorName}{r.eventType ? ` · ${EVENT_TYPE_LABELS[r.eventType]}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Reveal>
        </div>

        <aside className="venue__aside" aria-label="Book this venue">
          <div className="venue__sticky">
            <p className="venue__price">From {formatMoney(pricing.hourlyRateMinor, pricing.currency)} <span>/ hour</span></p>
            {!links.inWorkspace && <SelectionButtons venueId={venue.id} slug={venue.slug} initial={selection} signedIn={!!user} />}
            <AddToWorkspace target={{ source: 'VENUE', venueId: venue.id }} name={venue.name} category="VENUES" href={`/venues/${venue.slug}`}
              photo={venue.images[0] ? { url: venue.images[0].url, alt: venue.images[0].alt } : null} />
            <Suspense fallback={null}>
              <BookingPanel
                viewer={viewer}
                venue={{
                  id: venue.id,
                  slug: venue.slug,
                  name: venue.name,
                  timezone: venue.timezone,
                  currency: venue.currency,
                  eventTypes: venue.eventTypes,
                  policy,
                  bookingConditions: venue.bookingConditions,
                  cancellationPolicy: venue.cancellationPolicy,
                }}
              />
            </Suspense>
          </div>
        </aside>
      </div>
    </article>
  );
}
