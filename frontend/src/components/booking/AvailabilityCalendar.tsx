'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addDays, bookingWhenLabel, dayOfWeekOfDate, type OptionDay } from '@event-platform/shared';
import { userMessageFor } from '@/lib/api-client';

export type DayStatus = OptionDay['status'];

/** How each status reads, in words (also the cell's accessible name). */
export const DAY_STATUS_TEXT: Record<DayStatus, string> = {
  AVAILABLE: 'Available',
  PARTLY_BOOKED: 'Partly booked — some periods free',
  BOOKED: 'Fully booked',
  CLOSED: 'Closed',
  TOO_SOON: 'Not bookable yet — outside the booking period',
  PAST: 'Past',
};

const LEGEND: { status: DayStatus | 'SELECTED'; label: string }[] = [
  { status: 'AVAILABLE', label: 'Available' },
  { status: 'PARTLY_BOOKED', label: 'Partly booked' },
  { status: 'BOOKED', label: 'Booked' },
  { status: 'CLOSED', label: 'Closed' },
  { status: 'TOO_SOON', label: 'Not bookable' },
  { status: 'SELECTED', label: 'Your choice' },
];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const monthOf = (date: string) => `${date.slice(0, 7)}-01`;
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
}
const daysInMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
export const isOpenDay = (d: OptionDay | undefined) => d?.status === 'AVAILABLE' || d?.status === 'PARTLY_BOOKED';

export interface CalendarWindow {
  today: string;
  days: OptionDay[];
}

/**
 * Loads a listing's availability month by month and keeps it fresh: every day already seen is kept
 * (so moving between months is instant), and `reload()` fetches the shown month again after a
 * booking, a cancellation or a refused attempt.
 */
export function useAvailability<T extends CalendarWindow>(load: (from: string | undefined) => Promise<T>) {
  const [first, setFirst] = useState<T | null>(null);
  const [byDate, setByDate] = useState<Map<string, OptionDay>>(() => new Map());
  const [month, setMonth] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const today = useRef<string | null>(null);
  const lastKey = useRef<string | null>(null);

  useEffect(() => {
    // Months after the current one load from their first day; the current one from today.
    const from = month && today.current && month > monthOf(today.current) ? month : undefined;
    const key = `${from ?? ''}|${version}`;
    if (lastKey.current === key) return;
    lastKey.current = key;
    let live = true;
    let done = false;
    load(from).then(
      (next) => {
        done = true;
        if (!live) return;
        today.current = next.today;
        setFirst((f) => (f && from ? f : next));
        setByDate((m) => {
          const copy = new Map(m);
          for (const d of next.days) copy.set(d.date, d);
          return copy;
        });
        // Open on the first month that can be booked: late in a month, notice periods can leave none in it.
        setMonth((m) => m ?? monthOf(next.days.find(isOpenDay)?.date ?? next.today));
        setError(null);
        setLoading(false);
      },
      (e: unknown) => {
        done = true;
        if (!live) return;
        lastKey.current = null;
        setError(userMessageFor(e));
        setLoading(false);
      },
    );
    return () => {
      live = false;
      if (!done) lastKey.current = null; // unmounted (or re-run) before the answer: ask again
    };
  }, [month, version, load]);

  const showMonth = useCallback((m: string) => {
    setLoading(true);
    setMonth(m);
  }, []);
  const reload = useCallback(() => {
    setLoading(true);
    setVersion((v) => v + 1);
  }, []);
  return { info: first, byDate, month, showMonth, reload, error, loading };
}

/**
 * A month of dates coloured by availability before anything is chosen: available (green), partly
 * booked, booked (red), closed (faded) and not bookable (gray). Only open dates can be picked; the
 * chosen date — or range of days — is highlighted.
 */
export function AvailabilityCalendar({
  label,
  today,
  month,
  byDate,
  onMonth,
  loading,
  selected,
  rangeEnd,
  canSelect,
  onSelect,
  maxDate,
}: {
  label: string;
  today: string;
  month: string;
  byDate: ReadonlyMap<string, OptionDay>;
  onMonth: (month: string) => void;
  loading: boolean;
  /** The chosen date (or first day of a range). */
  selected: string | null;
  /** Last day of a chosen range, when there is one. */
  rangeEnd?: string | null;
  /** Whether a date can be picked right now (defaults to open dates). */
  canSelect?: (date: string, day: OptionDay | undefined) => boolean;
  onSelect: (date: string) => void;
  maxDate: string;
}) {
  const cells = useMemo(() => {
    const lead = (dayOfWeekOfDate(month) + 6) % 7; // Monday first
    const n = daysInMonth(month);
    return [...Array.from({ length: lead }, () => null), ...Array.from({ length: n }, (_, i) => addDays(month, i))];
  }, [month]);
  const [y, m] = month.split('-').map(Number) as [number, number];
  const prev = addMonths(month, -1);
  const next = addMonths(month, 1);
  const allowed = canSelect ?? ((_: string, d: OptionDay | undefined) => isOpenDay(d));
  const end = rangeEnd ?? selected;

  return (
    <div className="avail-cal" data-loading={loading || undefined}>
      <div className="avail-cal__head">
        <button type="button" className="avail-cal__nav" onClick={() => onMonth(prev)} disabled={prev < monthOf(today)} aria-label="Previous month">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <p className="avail-cal__month" aria-live="polite">{MONTHS[m - 1]} {y}</p>
        <button type="button" className="avail-cal__nav" onClick={() => onMonth(next)} disabled={next > maxDate} aria-label="Next month">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>
      <div className="avail-cal__grid" role="grid" aria-label={`${label}, ${MONTHS[m - 1]} ${y}`}>
        <div className="avail-cal__row avail-cal__row--head" role="row">
          {WEEKDAYS.map((w) => <span key={w} role="columnheader" className="avail-cal__weekday">{w}</span>)}
        </div>
        <div className="avail-cal__days" role="row">
          {cells.map((date, i) => {
            if (!date) return <span key={`pad-${i}`} className="avail-cal__pad" aria-hidden="true" />;
            const day = byDate.get(date);
            const status: DayStatus | 'UNKNOWN' = date < today ? 'PAST' : (day?.status ?? 'UNKNOWN');
            const pick = date >= today && date <= maxDate && allowed(date, day);
            const isSelected = date === selected || date === end;
            const inRange = !!(selected && end && date > selected && date < end);
            const text = status === 'UNKNOWN' ? (loading ? 'Checking…' : 'Not bookable') : DAY_STATUS_TEXT[status];
            return (
              <button
                key={date}
                type="button"
                role="gridcell"
                className="avail-cal__day"
                data-status={status}
                data-selected={isSelected || undefined}
                data-in-range={inRange || undefined}
                data-date={date}
                aria-selected={isSelected}
                aria-label={`${bookingWhenLabel(date, null, null)} — ${text}`}
                title={text}
                disabled={!pick}
                onClick={() => onSelect(date)}
              >
                <span className="avail-cal__num">{Number(date.slice(8))}</span>
                {status === 'PARTLY_BOOKED' && <span className="avail-cal__dot" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>
      <ul className="avail-cal__legend" aria-label="Calendar key">
        {LEGEND.map((l) => (
          <li key={l.status}><span className="avail-cal__swatch" data-status={l.status} aria-hidden="true" />{l.label}</li>
        ))}
      </ul>
    </div>
  );
}
