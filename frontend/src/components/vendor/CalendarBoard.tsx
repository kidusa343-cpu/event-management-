'use client';

import Link from 'next/link';
import { useCallback, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { CALENDAR_AHEAD_DAYS, CALENDAR_BACK_DAYS, addDays, bookingWhenLabel, dayOfWeekOfDate, type BusinessCalendar, type CalendarDay } from '@event-platform/shared';
import { DAY_STATE, WEEK, longDate, monthLabel, plural, shiftMonth, vendorLinks } from '@/lib/business';
import { businessApi } from '@/lib/business-api';
import { useOnReturn } from '@/lib/use-on-return';
import { DateLeaf } from './Bits';
import { useBusiness, useSave } from './BusinessContext';
import { Icon } from './Icon';
import { PeriodsPanel } from './PeriodsPanel';
import { TextField } from './fields';

const LEGEND: readonly CalendarDay['state'][] = ['OPEN', 'PARTLY_BOOKED', 'BOOKED', 'BLOCKED', 'CLOSED'];
/** Column of a date in a week that starts on Monday. */
const column = (date: string) => (dayOfWeekOfDate(date) + 6) % 7;
const REASONS = ['Private event', 'Maintenance', 'Holiday'] as const;

/**
 * One month of a venue, a listing or a single option. Tapping dates selects them (Shift adds a range,
 * a weekday's name adds that whole column), and the panel beside it switches them off or on. What it
 * shows are the same dates and bookings that decide what customers can book.
 */
export function CalendarBoard({ calendar, canEdit }: { calendar: BusinessCalendar; canEdit: boolean }) {
  const { orgId, failed } = useBusiness();
  const { save, busy } = useSave();
  const [data, setData] = useState(calendar);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [reason, setReason] = useState('');
  const [focused, setFocused] = useState<string | null>(null);
  const anchor = useRef<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const turn = useRef(0);

  const { target, id, today, month, days } = data;
  const chosen = days.filter((d) => selected.includes(d.date));
  const canClose = (d: CalendarDay) => d.state === 'OPEN' || d.state === 'CLOSED' || (target === 'listing' && d.state === 'PARTLY_BOOKED');
  const canOpen = (d: CalendarDay) => d.state === 'BLOCKED' && !(target === 'option' && d.blockedByListing);
  const toClose = chosen.filter(canClose);
  const toOpen = chosen.filter(canOpen);
  const entry = focused && days.some((d) => d.date === focused) ? focused : (days.find((d) => d.date >= today)?.date ?? days[0]!.date);
  const bookings = [...new Map(days.flatMap((d) => d.bookings.map((b) => [b.id, { ...b, date: d.date }] as const)).reverse()).values()].reverse();

  async function load(next: string) {
    const now = (turn.current += 1);
    setLoading(true);
    try {
      const fresh = await businessApi.calendar(orgId, target, id, next);
      if (now !== turn.current) return; // a later month was asked for in the meantime
      setData(fresh);
    } catch (error) {
      if (now === turn.current) failed(error);
    } finally {
      if (now === turn.current) setLoading(false);
    }
  }
  // A customer may have booked in the meantime. Failing is left for the next step, which says why.
  useOnReturn(useCallback(() => {
    const now = turn.current;
    void businessApi.calendar(orgId, target, id, month).then((fresh) => {
      if (now === turn.current) setData(fresh);
    }, () => undefined);
  }, [orgId, target, id, month]));
  function go(by: number) {
    setSelected([]);
    anchor.current = null;
    void load(shiftMonth(month, by));
  }

  function pick(date: string, event: MouseEvent) {
    setFocused(date);
    const from = anchor.current;
    anchor.current = date;
    if (event.shiftKey && from && from !== date) {
      const [a, b] = from < date ? [from, date] : [date, from];
      const range = days.filter((d) => d.date >= a && d.date <= b && d.state !== 'PAST').map((d) => d.date);
      return setSelected((s) => [...new Set([...s, ...range])]);
    }
    setSelected((s) => (s.includes(date) ? s.filter((d) => d !== date) : [...s, date]));
  }
  function pickWeekday(day: number) {
    const all = days.filter((d) => d.state !== 'PAST' && dayOfWeekOfDate(d.date) === day).map((d) => d.date);
    setSelected((s) => (all.every((d) => s.includes(d)) ? s.filter((d) => !all.includes(d)) : [...new Set([...s, ...all])]));
  }
  function onKeyDown(e: KeyboardEvent) {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (by === undefined) return;
    e.preventDefault();
    const to = addDays(entry, by);
    if (!to.startsWith(month)) return;
    setFocused(to);
    grid.current?.querySelector<HTMLElement>(`[data-date="${to}"]`)?.focus();
  }

  async function apply(available: boolean) {
    const dates = (available ? toOpen : toClose).map((d) => d.date);
    const words = dates.length === 1 ? bookingWhenLabel(dates[0]!, null, null) : plural(dates.length, 'date');
    const result = await save(() => businessApi.setDates(orgId, target, id, { dates, available, ...(!available && reason.trim() ? { reason: reason.trim() } : {}) }), {
      ok: available ? `${words} ${dates.length === 1 ? 'is' : 'are'} open again` : `${words} ${dates.length === 1 ? 'is' : 'are'} no longer available`,
      refresh: false,
    });
    if (!result) return;
    setSelected([]);
    setReason('');
    await load(month);
  }

  const one = chosen.length === 1 ? chosen[0]! : null;
  return (
    <div className="vd-calendar">
      <section className="vd-card vd-board" aria-label={`Calendar of ${data.name}`} data-loading={loading || undefined}>
        <header className="vd-board__head">
          <button type="button" className="icon-button" onClick={() => go(-1)} disabled={loading || month <= addDays(today, -CALENDAR_BACK_DAYS).slice(0, 7)} aria-label="Previous month"><Icon name="left" /></button>
          <h2 className="vd-board__month" aria-live="polite">{monthLabel(month)}</h2>
          <button type="button" className="icon-button" onClick={() => go(1)} disabled={loading || month >= addDays(today, CALENDAR_AHEAD_DAYS).slice(0, 7)} aria-label="Next month"><Icon name="right" /></button>
        </header>
        <div className="vd-board__week">
          {WEEK.map((w) => canEdit
            ? <button key={w.day} type="button" onClick={() => pickWeekday(w.day)} aria-label={`Select every ${w.long}`} title={`Select every ${w.long}`}>{w.short}</button>
            : <span key={w.day} aria-hidden="true">{w.short}</span>)}
        </div>
        <div ref={grid} role="group" aria-label={monthLabel(month)} className="vd-board__days" onKeyDown={onKeyDown}>
          {days.map((d, i) => {
            const who = d.bookings.map((b) => b.customer);
            const words = [longDate(d.date), DAY_STATE[d.state], d.state === 'BLOCKED' ? d.reason : null, who.length ? who.join(', ') : null].filter(Boolean).join(', ');
            return (
              <button key={d.date} type="button" className="vd-day" data-date={d.date} data-state={d.state} data-column={i === 0 ? column(d.date) + 1 : undefined} data-today={d.date === today || undefined} data-booked={who.length > 0 || undefined}
                aria-pressed={selected.includes(d.date)} aria-label={words} tabIndex={d.date === entry ? 0 : -1} disabled={d.state === 'PAST' && who.length === 0} onClick={(e) => pick(d.date, e)}>
                <span className="vd-day__number">{Number(d.date.slice(8))}</span>
                <span className="vd-day__note">{who.length > 1 ? plural(who.length, 'booking') : (who[0] ?? (d.state === 'BLOCKED' ? (d.reason ?? 'Off') : ''))}</span>
              </button>
            );
          })}
        </div>
        <ul className="vd-legend" aria-label="What the colours mean">
          {LEGEND.map((s) => <li key={s}><span className="vd-legend__swatch" data-state={s} aria-hidden="true" />{DAY_STATE[s]}</li>)}
        </ul>
      </section>

      <div className="vd-calendar__side">
        <section className="vd-card vd-panel vd-selection" aria-label="Selected dates" aria-live="polite" data-active={chosen.length > 0 || undefined}>
          {chosen.length === 0 ? (
            <>
              <h2 className="vd-panel__title">{canEdit ? 'Change your dates' : 'Your dates'}</h2>
              <p className="field-hint">
                {canEdit ? 'Choose the dates you want to switch off or open again. A weekday’s name chooses all of them.' : 'Choose a date to see its bookings.'}
                {canEdit && <span className="vd-keyboard-only"> Hold Shift for a range.</span>}
              </p>
            </>
          ) : (
            <>
              <h2 className="vd-panel__title">{one ? longDate(one.date) : `${plural(chosen.length, 'date')} selected`}</h2>
              {one && <p className="vd-selection__state"><span className="vd-legend__swatch" data-state={one.state} aria-hidden="true" />{DAY_STATE[one.state]}{one.state === 'BLOCKED' && one.reason ? `: ${one.reason}` : ''}</p>}
              {one && target === 'option' && one.blockedByListing && <p className="field-hint">The whole listing is off that day. Open it on the listing’s own calendar.</p>}
              {one?.state === 'CLOSED' && <p className="field-hint">Not one of your open days. <Link prefetch={false} href={vendorLinks.listing(data.listingId, 'availability')}>Change your week</Link></p>}
              {one && one.bookings.length > 0 && (
                <ul className="vd-booked">
                  {one.bookings.map((b) => <li key={b.id}><Link prefetch={false} href={vendorLinks.booking(b)}><strong>{b.customer}</strong><span className="field-hint">{b.label}</span></Link></li>)}
                </ul>
              )}
              {canEdit && toClose.length > 0 && (
                <>
                  <TextField label="Reason" hint="Only your business sees this." placeholder="Optional" value={reason} maxLength={160} onChange={setReason} />
                  <ul className="vd-chips__ideas" aria-label="Usual reasons">
                    {REASONS.map((r) => <li key={r}><button type="button" className="vd-idea" onClick={() => setReason(r)}>{r}</button></li>)}
                  </ul>
                </>
              )}
              {canEdit && (
                <div className="vd-selection__actions">
                  {toClose.length > 0 && <button type="button" className="button button--primary" disabled={busy || loading} onClick={() => void apply(false)}>Mark not available</button>}
                  {toOpen.length > 0 && <button type="button" className={`button ${toClose.length ? 'button--ghost' : 'button--primary'}`} disabled={busy || loading} onClick={() => void apply(true)}>Open again</button>}
                  <button type="button" className="button button--ghost" onClick={() => setSelected([])}>Clear</button>
                </div>
              )}
            </>
          )}
        </section>

        {data.periods.length > 0 && <PeriodsPanel calendar={data} canEdit={canEdit} onSaved={() => void load(month)} />}

        <section className="vd-card vd-panel vd-month" aria-labelledby="month-bookings">
          <h2 id="month-bookings" className="vd-panel__title">Booked in {monthLabel(month)}</h2>
          {bookings.length === 0 ? <p className="field-hint">No bookings this month.</p> : (
            <ul className="vd-booked">
              {bookings.map((b) => (
                <li key={b.id}><Link prefetch={false} href={vendorLinks.booking(b)}><DateLeaf date={b.date} /><span><strong>{b.customer}</strong><span className="field-hint">{b.label}</span></span></Link></li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
