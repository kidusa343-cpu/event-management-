'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  BOOKING_PERIOD_LABELS,
  addDays,
  bookingWhenLabel,
  datesBetween,
  type BookingPeriod,
  type OptionDay,
  type VendorBookingDto,
  type VendorCategory,
} from '@event-platform/shared';
import { usePlanning } from '@/components/planning/PlanningContext';
import { ApiError, api, newIdempotencyKey, userMessageFor } from '@/lib/api-client';
import { myPlanningHref } from '@/lib/planning';
import { useOnReturn } from '@/lib/use-on-return';
import { formatPrice } from '@/lib/vendor-format';
import { AvailabilityCalendar, DAY_STATUS_TEXT, isOpenDay, useAvailability } from './AvailabilityCalendar';

export interface VendorBookingSelection {
  packageId: string;
  quantities: Partial<Record<string, number>>;
  extras: { id: string; quantity: number }[];
}

/** What a period covers, in words, for the selectable cards. */
const PERIOD_HINT: Partial<Record<BookingPeriod, string>> = {
  MORNING: 'Breakfast to late morning',
  LUNCH: 'Midday',
  AFTERNOON: 'After lunch',
  DINNER: 'Evening meal',
  EVENING: 'Into the night',
  FULL_DAY: 'The whole day',
  FULL_PACKAGE: 'Every meal of the day',
};

const dayCount = (category: VendorCategory, n: number) =>
  category === 'ACCOMMODATION' ? `${n} ${n === 1 ? 'night' : 'nights'}` : `${n} ${n === 1 ? 'day' : 'days'}`;

/**
 * Book a vendor option at once, the way its category works — on one card, without separate forms:
 * a calendar coloured by availability, then a period as a card (catering, photo, entertainment,
 * activities), a range of whole days picked on the calendar (vehicles, rentals, rooms — one day at
 * least) or just the date (decoration, other services), and a summary of what is booked and its
 * price. Availability is rechecked on the server, which makes double booking impossible.
 */
export function VendorBookingPanel({ vendorSlug, optionSlug, optionName, packageName, category, currency, selection, totalMinor, onDays }: {
  vendorSlug: string;
  optionSlug: string;
  optionName: string;
  /** The package chosen above, named in the summary. */
  packageName: string;
  category: VendorCategory;
  currency: string;
  /** The package, quantities and extras shown in the estimate; null while they are invalid. */
  selection: VendorBookingSelection | null;
  /** The estimate's total for that selection (the server must agree, or the price changed). */
  totalMinor: number | null;
  /** Whole-day categories: the number of days (or nights) chosen, which the price depends on. */
  onDays: (days: number) => void;
}) {
  const plan = usePlanning();
  const router = useRouter();
  const pathname = usePathname();
  const planItemId = useSearchParams().get('plan_item');
  const loadCalendar = useCallback((from: string | undefined) => api.optionAvailability(vendorSlug, optionSlug, from), [vendorSlug, optionSlug]);
  const cal = useAvailability(loadCalendar);
  const { reload } = cal;
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [period, setPeriod] = useState<BookingPeriod | null>(null);
  const [notes, setNotes] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; signIn?: boolean } | null>(null);
  const [booked, setBooked] = useState<VendorBookingDto | null>(null);

  const mode = cal.info?.mode ?? null;
  const maxDays = cal.info?.maxDays ?? 30;
  const range = start ? (mode === 'DAYS' && end ? datesBetween(start, end) : [start]) : [];

  useEffect(() => {
    if (mode === 'DAYS') onDays(Math.max(1, range.length));
  }, [mode, range.length, onDays]);

  useOnReturn(reload); // someone may have booked in the meantime

  const dayOf = (d: string) => cal.byDate.get(d);
  const free = (d: OptionDay | undefined) => !!d && (d.status === 'AVAILABLE' || (d.status === 'PARTLY_BOOKED' && mode === 'PERIOD'));
  const spanFree = (a: string, b: string) => {
    const days = datesBetween(a, b);
    return days.length <= maxDays && days.every((d) => free(dayOf(d)));
  };
  const pickingEnd = mode === 'DAYS' && start !== null && end === null;

  /** Open dates only; while choosing the last hire day, only days that keep the run unbroken. */
  function canSelect(date: string, day: OptionDay | undefined): boolean {
    if (!free(day)) return false;
    if (pickingEnd && start && date > start) return spanFree(start, date);
    return true;
  }

  function pick(date: string) {
    setError(null);
    if (mode !== 'DAYS') {
      setStart(date);
      setPeriod(null);
      return;
    }
    if (start && end === null && date >= start && spanFree(start, date)) setEnd(date);
    else {
      setStart(date);
      setEnd(null);
    }
  }

  if (booked) {
    return (
      <div className="booking-panel booking-panel--done" role="status" data-testid="vendor-booking-confirmed">
        <p className="booking-panel__title">Booked ✓</p>
        <p>
          <strong>{optionName}</strong> is booked for {bookingWhenLabel(booked.startDate, booked.endDate, booked.period)}. Total{' '}
          <strong>{formatPrice(booked.totalMinor, booked.currency)}</strong>.
        </p>
        {booked.planItemId && plan && <p>It is in My Choices for {plan.name}, at the booked price.</p>}
        <div className="ws-row">
          {plan && <Link prefetch={false} href={myPlanningHref(plan.id)} className="button button--primary button--small">See it in My Planning</Link>}
          {!plan && <Link prefetch={false} href="/my-events" className="button button--secondary button--small">My Events</Link>}
          <button type="button" className="button button--ghost button--small" onClick={() => { setBooked(null); setStart(null); setEnd(null); setPeriod(null); }}>
            Book other dates
          </button>
        </div>
      </div>
    );
  }

  const startDay = start ? dayOf(start) : undefined;
  const freePeriods = mode === 'PERIOD' && startDay ? startDay.freePeriods : [];
  const rangeOk = range.length > 0 && range.every((d) => free(dayOf(d))) && range.length <= maxDays;
  const periodOk = mode !== 'PERIOD' || (period !== null && freePeriods.includes(period));
  const ready = rangeOk && periodOk && selection !== null && totalMinor !== null;
  const words = category === 'ACCOMMODATION'
    ? { first: 'first night', last: 'last night' }
    : category === 'TRANSPORTATION' ? { first: 'first hire day', last: 'last hire day' } : { first: 'first day', last: 'last day' };

  async function book() {
    if (!ready || !selection || totalMinor === null || !start) return;
    setBusy(true);
    setError(null);
    try {
      const workspace = plan?.canDecide ? { workspaceId: plan.id, ...(planItemId ? { planItemId } : {}) } : {};
      const last = range[range.length - 1]!;
      const result = await api.bookVendor(
        {
          vendorSlug,
          optionSlug,
          packageId: selection.packageId,
          quantities: Object.fromEntries(Object.entries(selection.quantities).filter((e): e is [string, number] => e[1] !== undefined)),
          extras: selection.extras,
          date: start,
          ...(mode === 'DAYS' && last !== start ? { endDate: last } : {}),
          ...(mode === 'PERIOD' && period ? { period } : {}),
          expectedTotalMinor: totalMinor,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
          ...workspace,
        },
        key,
      );
      setBooked(result);
      setKey(newIdempotencyKey());
      reload();
      if (plan) router.refresh(); // My Planning and the browse bar show it at once
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null;
      if (code === 'UNAUTHENTICATED') setError({ message: 'Sign in to book.', signIn: true });
      else if (code === 'VALIDATION_ERROR' && e instanceof ApiError && e.details?.[0]) setError({ message: e.details[0].message });
      else if (code === 'NOT_FOUND') setError({ message: 'This is no longer offered. Please choose something else.' });
      else setError({ message: userMessageFor(e) });
      // The vendor changed the listing while it was open here: show what it is now.
      if (code === 'PRICE_CHANGED' || code === 'NOT_FOUND' || code === 'VALIDATION_ERROR') router.refresh();
      if (code === 'SLOT_UNAVAILABLE' || code === 'NOT_AVAILABLE' || code === 'PRICE_CHANGED') {
        setKey(newIdempotencyKey());
        setPeriod(null);
        reload();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="booking-panel booking-card vendor-booking" aria-label={`Book ${optionName}`} data-testid="vendor-booking">
      <h4 className="booking-panel__title">Book {optionName}</h4>
      {cal.error && <p className="field-error" role="alert">{cal.error}</p>}
      {!cal.info && !cal.error && <p className="field-hint" role="status">Loading the calendar…</p>}
      {cal.info && cal.month && (
        <>
          <p className="booking-card__label">
            {mode === 'PERIOD' && '1 · Choose a date'}
            {mode === 'DAYS' && (pickingEnd ? `Now tap the ${words.last} — or keep just one day` : `1 · Tap the ${words.first}, then the ${words.last}`)}
            {mode === 'DATE' && '1 · Choose the date'}
          </p>
          <AvailabilityCalendar
            label={`Availability of ${optionName}`}
            today={cal.info.today}
            month={cal.month}
            byDate={cal.byDate}
            onMonth={cal.showMonth}
            loading={cal.loading}
            selected={start}
            rangeEnd={mode === 'DAYS' ? end : null}
            canSelect={canSelect}
            onSelect={pick}
            maxDate={addDays(cal.info.today, 365)}
          />
          {mode === 'DAYS' && <p className="field-hint">Hired by the whole day — one day at least, up to {maxDays} days in a row.</p>}
          {start && startDay && !isOpenDay(startDay) && <p className="field-hint">{bookingWhenLabel(start, null, null)}: {DAY_STATUS_TEXT[startDay.status]}.</p>}

          {mode === 'PERIOD' && start && startDay && (
            <div className="booking-card__step">
              <p className="booking-card__label">2 · Choose a period on {bookingWhenLabel(start, null, null)}</p>
              <div className="period-cards" role="radiogroup" aria-label={`Periods on ${bookingWhenLabel(start, null, null)}`}>
                {cal.info.periods.map((p) => {
                  const open = freePeriods.includes(p);
                  return (
                    <button key={p} type="button" role="radio" aria-checked={period === p} disabled={!open}
                      className="period-card" data-available={open} data-testid={`period-${p}`} onClick={() => { setPeriod(p); setError(null); }}>
                      <span className="period-card__name">{BOOKING_PERIOD_LABELS[p]}</span>
                      <span className="period-card__time">{PERIOD_HINT[p] ?? ''}</span>
                      <span className="period-card__price">{open ? 'Available' : 'Booked'}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {start && (
            <div className="booking-card__summary" aria-label="Your booking">
              <p className="booking-card__label">{mode === 'PERIOD' ? '3' : '2'} · Check and book</p>
              <p className="booking-card__what"><strong>{optionName}</strong> · {packageName}</p>
              <p className="booking-card__when" data-testid="vendor-booking-when">
                {bookingWhenLabel(range[0]!, range[range.length - 1]!, mode === 'PERIOD' ? period : null)}
                {mode === 'DAYS' && ` (${dayCount(category, range.length)})`}
                {mode === 'PERIOD' && !period && ' · choose a period'}
              </p>
              {totalMinor !== null && <p className="booking-card__total">Total <strong data-testid="vendor-booking-total">{formatPrice(totalMinor, currency)}</strong></p>}
              {selection === null && <p className="field-error">Fix the package quantities above to book.</p>}
              <details className="booking-card__more">
                <summary>Add a note for the supplier</summary>
                <div className="field">
                  <label htmlFor={`vb-notes-${optionSlug}`}>Notes for the supplier (optional)</label>
                  <textarea id={`vb-notes-${optionSlug}`} rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
                </div>
              </details>
              <button type="button" className="button button--primary button--block" disabled={!ready || busy} onClick={() => void book()}>
                {busy ? 'Booking…' : 'Book now'}
              </button>
              <p className="field-hint">
                Confirmed at once at the listed price shown{plan?.canDecide ? ` and added to My Choices for ${plan.name}` : ''}.
              </p>
            </div>
          )}
          {error && (
            <p className="field-error" role="alert">
              {error.message} {error.signIn && <Link prefetch={false} href={`/login?next=${encodeURIComponent(pathname)}`}>Sign in</Link>}
            </p>
          )}
        </>
      )}
    </section>
  );
}
