'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addDays,
  bookingWhenLabel,
  type AvailabilityIssue,
  type BookingPeriod,
  type EventType,
  type VenueBookingResult,
  type VenueDetail,
  type VenuePeriods,
} from '@event-platform/shared';
import { usePlanning } from '@/components/planning/PlanningContext';
import { ApiError, api, newIdempotencyKey, userMessageFor } from '@/lib/api-client';
import { EVENT_TYPE_LABELS, formatMoney, formatRange } from '@/lib/format';
import { myPlanningHref } from '@/lib/planning';
import { AvailabilityCalendar, DAY_STATUS_TEXT, isOpenDay, useAvailability } from './booking/AvailabilityCalendar';

export interface BookingPanelVenue {
  id: string;
  slug: string;
  name: string;
  timezone: string;
  currency: string;
  eventTypes: EventType[];
  policy: VenueDetail['policy'];
  bookingConditions: string[];
  cancellationPolicy: string;
}

export type Viewer = 'anonymous' | 'unverified' | 'verified';

const ISSUE_TEXT: Record<AvailabilityIssue, string> = {
  MISALIGNED: 'Not offered then',
  TOO_SHORT: 'Not offered then',
  TOO_LONG: 'Not offered then',
  TOO_SOON: 'Needs more notice',
  TOO_FAR: 'Too far ahead to book yet',
  OUTSIDE_OPENING_HOURS: 'Not offered on this date',
  CONFLICT: 'Booked',
  BLACKOUT: 'Closed',
  OVER_CAPACITY: 'Too many guests',
};

const time = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));

type Period = VenuePeriods['periods'][number];

/**
 * Book a venue in three clear steps on one card: a month calendar coloured by availability (before
 * any date is chosen), the periods the venue offers that day as cards — booked ones shown but not
 * selectable — and a summary of exactly what is booked and what it costs. The server rechecks
 * availability and price when confirming, and only one customer can ever get a period.
 */
export function BookingPanel({ venue, viewer }: { venue: BookingPanelVenue; viewer: Viewer }) {
  const plan = usePlanning();
  const router = useRouter();
  const planItemId = useSearchParams().get('plan_item');
  const loadCalendar = useCallback((from: string | undefined) => api.venueCalendar(venue.id, from), [venue.id]);
  const cal = useAvailability(loadCalendar);
  const { reload } = cal;
  const [date, setDate] = useState<string | null>(null);
  const [guests, setGuests] = useState(String(Math.min(50, venue.policy.maxGuests)));
  const [periods, setPeriods] = useState<VenuePeriods | null>(null);
  const [loading, setLoading] = useState(false);
  const [chosen, setChosen] = useState<BookingPeriod | null>(null);
  const [eventType, setEventType] = useState<EventType>(venue.eventTypes[0] ?? 'CELEBRATION');
  const [notes, setNotes] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [booked, setBooked] = useState<VenueBookingResult | null>(null);
  const guestCount = Number(guests);
  const guestsOk = Number.isInteger(guestCount) && guestCount >= 1 && guestCount <= venue.policy.maxGuests;

  const latest = useRef(0);
  async function load(d: string | null, g: number) {
    const mine = ++latest.current; // only the answer to the latest date/guests is shown
    if (!d || !Number.isInteger(g) || g < 1 || g > venue.policy.maxGuests) {
      setPeriods(null);
      return;
    }
    setLoading(true);
    try {
      const next = await api.venuePeriods(venue.id, d, g);
      if (mine === latest.current) setPeriods(next);
    } catch (e) {
      if (mine !== latest.current) return;
      setPeriods(null);
      setMessage(userMessageFor(e));
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }

  // Bookings and cancellations made elsewhere show up when the customer comes back to the tab.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reload]);

  function pickDate(d: string) {
    setDate(d);
    setChosen(null);
    setMessage(null);
    void load(d, guestCount);
  }

  if (booked) {
    return (
      <div className="booking-panel booking-panel--done" role="status" data-testid="venue-booking-confirmed">
        <p className="booking-panel__title">Booked ✓</p>
        <p>
          <strong>{venue.name}</strong> is booked for you on {bookingWhenLabel(booked.date, null, booked.period)} (
          {formatRange(booked.startsAt, booked.endsAt, booked.timezone)}). Total <strong>{formatMoney(booked.totalMinor, booked.currency)}</strong>.
        </p>
        {booked.planItemId && plan && <p>It is in My Choices for {plan.name}, at the booked price.</p>}
        <div className="ws-row">
          {plan && <Link prefetch={false} href={myPlanningHref(plan.id)} className="button button--primary button--small">See it in My Planning</Link>}
          {!plan && <Link prefetch={false} href="/planning" className="button button--primary button--small">See my bookings</Link>}
          <button type="button" className="button button--ghost button--small" onClick={() => { setBooked(null); setDate(null); setPeriods(null); setChosen(null); }}>
            Book another period
          </button>
        </div>
      </div>
    );
  }

  const day = date ? cal.byDate.get(date) : undefined;
  // Only the periods this venue offers on that date are shown; booked ones stay visible but disabled.
  const shown: Period[] = (periods?.periods ?? []).filter((p) => p.startsAt && p.endsAt && !p.issues.includes('OUTSIDE_OPENING_HOURS'));
  const selected: Period | undefined = shown.find((p) => p.period === chosen && p.available);
  const tz = periods?.timezone ?? venue.timezone;

  async function book() {
    if (!selected?.quote || !date) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await api.bookVenue(
        {
          venueId: venue.id,
          date,
          period: selected.period,
          guestCount,
          eventType,
          expectedTotalMinor: selected.quote.totalMinor,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
          ...(plan?.canDecide ? { workspaceId: plan.id, ...(planItemId ? { planItemId } : {}) } : {}),
        },
        key, // reused if this exact submission is retried
      );
      setBooked(result);
      setKey(newIdempotencyKey());
      reload();
      if (plan) router.refresh(); // My Planning and the browse bar show it at once
    } catch (e) {
      setMessage(userMessageFor(e));
      if (e instanceof ApiError && ['PRICE_CHANGED', 'VENUE_UNAVAILABLE', 'SLOT_UNAVAILABLE', 'NOT_AVAILABLE'].includes(e.code)) {
        setKey(newIdempotencyKey());
        setChosen(null);
        reload();
        void load(date, guestCount).then(() => setMessage(userMessageFor(e)));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="booking-panel booking-card" aria-labelledby={`book-${venue.slug}`} data-testid="venue-booking">
      <h2 id={`book-${venue.slug}`} className="booking-panel__title">Book this venue</h2>
      <div className="booking-card__step">
        <p className="booking-card__label">1 · Choose a date</p>
        {cal.error && <p className="field-error" role="alert">{cal.error}</p>}
        {cal.info && cal.month ? (
          <AvailabilityCalendar
            label={`Availability of ${venue.name}`}
            today={cal.info.today}
            month={cal.month}
            byDate={cal.byDate}
            onMonth={cal.showMonth}
            loading={cal.loading}
            selected={date}
            onSelect={pickDate}
            maxDate={addDays(cal.info.today, venue.policy.horizonDays)}
          />
        ) : (
          !cal.error && <p className="field-hint" role="status">Loading the calendar…</p>
        )}
        {date && day && !isOpenDay(day) && <p className="field-hint">{bookingWhenLabel(date, null, null)}: {DAY_STATUS_TEXT[day.status]}.</p>}
      </div>

      <div className="booking-card__step booking-card__guests">
        <label htmlFor={`bk-guests-${venue.slug}`} className="booking-card__label">Guests</label>
        <input id={`bk-guests-${venue.slug}`} name="guestCount" type="number" inputMode="numeric" min={1} max={venue.policy.maxGuests} value={guests}
          onChange={(e) => { setGuests(e.target.value); setChosen(null); void load(date, Number(e.target.value)); }}
          aria-invalid={!guestsOk} aria-describedby={guestsOk ? undefined : `bk-guests-error-${venue.slug}`} />
        <span className="field-hint">Up to {venue.policy.maxGuests}</span>
        {!guestsOk && <p id={`bk-guests-error-${venue.slug}`} className="field-error">Enter 1 to {venue.policy.maxGuests} guests.</p>}
      </div>

      {date && (
        <div className="booking-card__step">
          <p className="booking-card__label">2 · Choose a period on {bookingWhenLabel(date, null, null)}</p>
          {loading && <p className="field-hint" role="status">Checking the periods…</p>}
          {periods && shown.length === 0 && <p className="field-hint">The venue offers no periods on this date.</p>}
          {periods && shown.length > 0 && (
            <div className="period-cards" role="radiogroup" aria-label={`Periods on ${bookingWhenLabel(date, null, null)}`}>
              {shown.map((p) => {
                const why = p.available ? null : (p.issues.map((i) => ISSUE_TEXT[i])[0] ?? 'Not available');
                return (
                  <button key={p.period} type="button" role="radio" aria-checked={chosen === p.period} disabled={!p.available}
                    className="period-card" data-available={p.available} data-testid={`period-${p.period}`}
                    onClick={() => { setChosen(p.period); setMessage(null); }}>
                    <span className="period-card__name">{p.label}</span>
                    <span className="period-card__time">{time(p.startsAt!, tz)} – {time(p.endsAt!, tz)}</span>
                    <span className="period-card__price">{p.available && p.quote ? formatMoney(p.quote.totalMinor, p.quote.currency) : why}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {message && <p role="alert" className="notice notice--error">{message}</p>}

      {selected?.quote && (
        <div className="booking-card__summary" aria-label="Your booking">
          <p className="booking-card__label">3 · Check and book</p>
          <p className="booking-card__what"><strong>{venue.name}</strong></p>
          <p className="booking-card__when">{bookingWhenLabel(date!, null, selected.period)} · {time(selected.startsAt!, tz)} – {time(selected.endsAt!, tz)} · {guestCount} guests</p>
          <dl className="quote__lines">
            {selected.quote.lines.map((l, i) => (
              <div key={`${l.label}-${i}`} className="quote__line">
                <dt>{l.label}</dt>
                <dd>{formatMoney(l.amountMinor, selected.quote!.currency)}</dd>
              </div>
            ))}
            <div className="quote__line quote__line--total">
              <dt>Total</dt>
              <dd data-testid="venue-total">{formatMoney(selected.quote.totalMinor, selected.quote.currency)}</dd>
            </div>
            <div className="quote__line">
              <dt>Deposit on confirmation</dt>
              <dd>{formatMoney(selected.quote.depositMinor, selected.quote.currency)}</dd>
            </div>
          </dl>

          {viewer === 'anonymous' && (
            <Link className="button button--primary button--block" href={`/login?next=${encodeURIComponent(window.location.pathname)}`}>Sign in to book</Link>
          )}
          {viewer === 'unverified' && (
            <p className="notice">Please verify your email address before booking. <Link href="/account">Account</Link></p>
          )}
          {viewer === 'verified' && (
            <>
              <details className="booking-card__more">
                <summary>Event type ({EVENT_TYPE_LABELS[eventType]}) and notes</summary>
                <div className="field">
                  <label htmlFor={`bk-type-${venue.slug}`}>Event type</label>
                  <select id={`bk-type-${venue.slug}`} value={eventType} onChange={(e) => setEventType(e.target.value as EventType)}>
                    {venue.eventTypes.map((t) => <option key={t} value={t}>{EVENT_TYPE_LABELS[t]}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor={`bk-notes-${venue.slug}`}>Notes for the venue (optional)</label>
                  <textarea id={`bk-notes-${venue.slug}`} rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
                </div>
              </details>
              <button type="button" className="button button--primary button--block" disabled={busy} onClick={() => void book()}>
                {busy ? 'Booking…' : 'Book now'}
              </button>
              <p className="field-hint">
                Booking confirms this period at once at the total shown{plan?.canDecide ? ` and adds it to My Choices for ${plan.name}` : ''}.
                By booking you accept the venue’s <a href="#conditions-h">booking conditions and cancellation policy</a>.
              </p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
