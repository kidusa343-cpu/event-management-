'use client';

import { useState, type FormEvent } from 'react';
import { BOOKING_PERIOD_LABELS, venuePeriodWindowsSchema, type BookingPeriod, type BusinessCalendar } from '@event-platform/shared';
import { minuteToTime, timeToMinute } from '@/lib/business';
import { businessApi } from '@/lib/business-api';
import { useBusiness, useSave } from './BusinessContext';
import { PillGroup } from './fields';

type VenuePeriodKey = 'MORNING' | 'LUNCH' | 'DINNER' | 'FULL_DAY';
interface Row {
  period: BookingPeriod;
  offered: boolean;
  from: string;
  to: string;
}
const USUAL: Partial<Record<BookingPeriod, [string, string]>> = { MORNING: ['08:00', '12:00'], LUNCH: ['12:00', '16:00'], DINNER: ['18:00', '23:00'], FULL_DAY: ['08:00', '23:00'] };
const rowsOf = (c: BusinessCalendar): Row[] =>
  c.periods.map((p) => {
    const [from, to] = p.window ? [minuteToTime(p.window[0]), minuteToTime(p.window[1])] : (USUAL[p.period] ?? ['', '']);
    return { period: p.period, offered: p.offered, from, to };
  });

/** The parts of the day customers can book. A venue also sets the hours of each. */
export function PeriodsPanel({ calendar, canEdit, onSaved }: { calendar: BusinessCalendar; canEdit: boolean; onSaved: () => void }) {
  const { orgId, notify } = useBusiness();
  const { save, busy } = useSave();
  const [saved, setSaved] = useState(() => rowsOf(calendar));
  const [rows, setRows] = useState(saved);
  const dirty = JSON.stringify(rows) !== JSON.stringify(saved);
  const venue = calendar.target === 'venue';
  const change = (period: BookingPeriod, next: Partial<Row>) => setRows((all) => all.map((r) => (r.period === period ? { ...r, ...next } : r)));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const offered = rows.filter((r) => r.offered);
    if (offered.length === 0) return notify('Offer at least one period, or mark the dates as not available.', 'problem');
    let run: () => Promise<unknown>;
    if (venue) {
      const windows = {} as Record<VenuePeriodKey, [number, number] | null>;
      for (const r of rows) {
        const start = timeToMinute(r.from);
        const end = start === null ? null : timeToMinute(r.to, start); // 18:00 – 02:00 ends the next morning
        if (r.offered && (start === null || end === null)) return notify(`Enter the hours of ${BOOKING_PERIOD_LABELS[r.period]}.`, 'problem');
        windows[r.period as VenuePeriodKey] = r.offered ? [start!, end!] : null;
      }
      const checked = venuePeriodWindowsSchema.safeParse(windows);
      if (!checked.success) return notify(checked.error.issues[0]!.message, 'problem');
      run = () => businessApi.setVenuePeriods(orgId, calendar.id, windows);
    } else {
      run = () => businessApi.setOptionPeriods(orgId, calendar.id, offered.map((r) => r.period));
    }
    const result = await save(run, { ok: 'Booking periods saved', refresh: false });
    if (!result) return;
    setSaved(rows);
    onSaved();
  }

  return (
    <form className="vd-card vd-panel vd-periods" aria-label="Booking periods" onSubmit={(e) => void onSubmit(e)} noValidate>
      <h2 className="vd-panel__title">Booking periods</h2>
      <p className="field-hint">The parts of the day customers can book. Each one can be booked once a day.</p>
      <fieldset className="vd-form__fields" disabled={!canEdit}>
        {venue ? (
          <ul className="vd-hours">
            {rows.map((r) => {
              const name = BOOKING_PERIOD_LABELS[r.period];
              return (
                <li key={r.period} data-open={r.offered || undefined}>
                  <label className="vd-choice">
                    <input type="checkbox" className="visually-hidden" checked={r.offered} onChange={(e) => change(r.period, { offered: e.target.checked })} />
                    <span>{name}</span>
                  </label>
                  {r.offered ? (
                    <span className="vd-hours__times">
                      <input type="time" aria-label={`${name} starts`} value={r.from} onChange={(e) => change(r.period, { from: e.target.value })} />
                      <span aria-hidden="true">to</span>
                      <input type="time" aria-label={`${name} ends`} value={r.to} onChange={(e) => change(r.period, { to: e.target.value })} />
                    </span>
                  ) : <span className="field-hint">Not offered</span>}
                </li>
              );
            })}
          </ul>
        ) : (
          <PillGroup label="Offered" options={rows.map((r) => ({ value: r.period, label: BOOKING_PERIOD_LABELS[r.period] }))} value={rows.filter((r) => r.offered).map((r) => r.period)}
            onChange={(chosen) => setRows((all) => all.map((r) => ({ ...r, offered: chosen.includes(r.period) })))} />
        )}
      </fieldset>
      {canEdit && <button type="submit" className="button button--primary button--small" disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save periods'}</button>}
    </form>
  );
}
