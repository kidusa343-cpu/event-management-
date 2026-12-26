'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { BOOKING_PERIOD_LABELS, bookingWhenLabel, type BookingPeriod, type SupplierAvailability as Listing } from '@event-platform/shared';
import { api, userMessageFor } from '@/lib/api-client';

const toTime = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function toMinute(value: string, after: number | null): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  let minute = Number(m[1]) * 60 + Number(m[2]);
  if (after !== null && minute <= after) minute += 1440; // ends after midnight
  return minute;
}

type VenuePeriodKey = 'MORNING' | 'LUNCH' | 'DINNER' | 'FULL_DAY';

/**
 * A supplier manages one listing's availability: which periods it is offered in (and, for a venue,
 * the hours of each), and which dates are blocked. Booked dates are shown and cannot be blocked.
 */
export function SupplierAvailability({ orgId, listing, canEdit }: { orgId: string; listing: Listing; canEdit: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const venue = listing.kind === 'VENUE';

  async function run(action: () => Promise<unknown>, ok: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ ok: true, text: ok });
      router.refresh();
    } catch (e) {
      setMessage({ ok: false, text: userMessageFor(e) });
    } finally {
      setBusy(false);
    }
  }

  function savePeriods(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    if (venue) {
      const windows = {} as Record<VenuePeriodKey, [number, number] | null>;
      for (const p of listing.periods) {
        const key = p.period as VenuePeriodKey;
        if (f.get(`offered-${p.period}`) !== 'on') {
          windows[key] = null;
          continue;
        }
        const start = toMinute(String(f.get(`start-${p.period}`) ?? ''), null);
        const end = start === null ? null : toMinute(String(f.get(`end-${p.period}`) ?? ''), start);
        if (start === null || end === null) return setMessage({ ok: false, text: `Enter the hours of ${BOOKING_PERIOD_LABELS[p.period]}.` });
        windows[key] = [start, end];
      }
      void run(() => api.setVenuePeriods(orgId, listing.id, windows), 'Periods saved');
    } else {
      const periods = listing.periods.filter((p) => f.get(`offered-${p.period}`) === 'on').map((p) => p.period as BookingPeriod);
      void run(() => api.setOptionPeriods(orgId, listing.id, periods), 'Periods saved');
    }
  }

  function block(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const date = String(f.get('date') ?? '');
    const reason = String(f.get('reason') ?? '').trim() || undefined;
    if (!date) return setMessage({ ok: false, text: 'Choose a date to block.' });
    void run(() => (venue ? api.blockVenueDate(orgId, listing.id, date, reason) : api.blockOptionDate(orgId, listing.id, date, reason)), `${bookingWhenLabel(date, null, null)} blocked`);
  }

  const unblock = (date: string) =>
    run(() => (venue ? api.unblockVenueDate(orgId, listing.id, date) : api.unblockOptionDate(orgId, listing.id, date)), `${bookingWhenLabel(date, null, null)} is open again`);

  return (
    <li className="mini-card mini-card--wide supplier-listing" data-testid={`availability-${listing.id}`}>
      <div className="supplier-listing__body">
        <h3 className="mini-card__title">{listing.name}</h3>

        {listing.periods.length > 0 ? (
          <form onSubmit={savePeriods} aria-label={`Periods offered by ${listing.name}`} className="supplier-listing__periods">
            {listing.periods.map((p) => (
              <div key={p.period} className="supplier-period">
                <label className="checkbox">
                  <input type="checkbox" name={`offered-${p.period}`} defaultChecked={p.offered} disabled={!canEdit} />
                  <span>{BOOKING_PERIOD_LABELS[p.period]}</span>
                </label>
                {venue && (
                  <span className="supplier-period__hours">
                    <input type="time" name={`start-${p.period}`} aria-label={`${BOOKING_PERIOD_LABELS[p.period]} starts`} defaultValue={p.window ? toTime(p.window[0]) : ''} disabled={!canEdit} />
                    <span aria-hidden="true">–</span>
                    <input type="time" name={`end-${p.period}`} aria-label={`${BOOKING_PERIOD_LABELS[p.period]} ends`} defaultValue={p.window ? toTime(p.window[1]) : ''} disabled={!canEdit} />
                  </span>
                )}
              </div>
            ))}
            {canEdit && <button type="submit" className="button button--secondary button--small" disabled={busy}>Save periods</button>}
          </form>
        ) : (
          <p className="field-hint">Booked by whole days.</p>
        )}

        <div className="supplier-listing__dates">
          <div>
            <h4 className="eyebrow">Blocked dates</h4>
            {listing.blockedDates.length === 0 ? <p className="field-hint">None.</p> : (
              <ul className="supplier-dates">
                {listing.blockedDates.map((d) => (
                  <li key={d.date}>
                    {bookingWhenLabel(d.date, null, null)}{d.reason ? ` · ${d.reason}` : ''}
                    {canEdit && <button type="button" className="link-button" disabled={busy} onClick={() => void unblock(d.date)}>Open again</button>}
                  </li>
                ))}
              </ul>
            )}
            {canEdit && (
              <form onSubmit={block} className="supplier-block" aria-label={`Block a date for ${listing.name}`}>
                <input type="date" name="date" aria-label="Date to block" />
                <input type="text" name="reason" maxLength={160} placeholder="Reason (optional)" aria-label="Reason" />
                <button type="submit" className="button button--ghost button--small" disabled={busy}>Block date</button>
              </form>
            )}
          </div>
          <div>
            <h4 className="eyebrow">Booked</h4>
            {listing.bookedDates.length === 0 ? <p className="field-hint">No bookings yet.</p> : (
              <ul className="supplier-dates">{listing.bookedDates.map((d, i) => <li key={`${d.date}-${i}`}>{d.label}</li>)}</ul>
            )}
          </div>
        </div>
        {message && <p className={message.ok ? 'notice notice--success' : 'field-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
      </div>
    </li>
  );
}
