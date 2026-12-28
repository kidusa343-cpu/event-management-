'use client';

import { useEffect, useRef, useState } from 'react';
import type { BusinessPerformance } from '@event-platform/shared';
import { monthLabel, plural } from '@/lib/business';
import { formatPrice } from '@/lib/vendor-format';

/** "1.2M", "36K", "950": short enough to sit on top of a column. */
export const compact = (minor: number) => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(minor / 100);

/**
 * Value of the bookings made in each of the last six months: one series, one colour. Only the best and
 * the current month carry a figure; every month answers to the pointer, to Tab and to touch, and the
 * same figures are listed below for anyone who would rather read them.
 */
export function BookedValue({ performance }: { performance: BusinessPerformance }) {
  const { months, currency } = performance;
  const plot = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const top = Math.max(...months.map((m) => m.valueMinor), 1);
  const best = months.reduce((b, m, i) => (m.valueMinor > months[b]!.valueMinor ? i : b), 0);
  const last = months.length - 1;

  // Heights are set from script: the content security policy allows no style attributes in the page.
  useEffect(() => {
    plot.current?.querySelectorAll<HTMLElement>('[data-column]').forEach((el, i) => el.style.setProperty('--value', months[i]!.valueMinor > 0 ? `max(3px, ${((months[i]!.valueMinor / top) * 100).toFixed(2)}%)` : '0px'));
  }, [months, top]);

  const words = (i: number) => `${formatPrice(months[i]!.valueMinor, currency)} from ${plural(months[i]!.bookings, 'booking')}`;
  return (
    <div className="vd-chart">
      <ul ref={plot} className="vd-chart__plot" onPointerLeave={() => setActive(null)}>
        {months.map((m, i) => (
          <li key={m.month} className="vd-chart__slot">
            <button
              type="button"
              className="vd-chart__column"
              data-active={active === i || undefined}
              aria-label={`${monthLabel(m.month)}: ${words(i)}`}
              onPointerEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              onClick={() => setActive(i)}
            >
              {m.valueMinor > 0 && (i === best || i === last) && active === null && <span className="vd-chart__cap" aria-hidden="true">{compact(m.valueMinor)}</span>}
              <span className="vd-chart__bar" data-column="" />
              {active === i && (
                <span className="vd-chart__tip" data-side={i > 3 ? 'end' : i < 2 ? 'start' : undefined} aria-hidden="true">
                  <strong>{formatPrice(m.valueMinor, currency)}</strong>
                  <span>{plural(m.bookings, 'booking')} · {monthLabel(m.month)}</span>
                </span>
              )}
            </button>
            <span className="vd-chart__month" aria-hidden="true">{monthLabel(m.month, 'short')}</span>
          </li>
        ))}
      </ul>
      <details className="vd-chart__table">
        <summary>Show the figures</summary>
        <table>
          <thead><tr><th scope="col">Month</th><th scope="col">Bookings</th><th scope="col">Booked value</th></tr></thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}><th scope="row">{monthLabel(m.month)}</th><td>{m.bookings}</td><td>{formatPrice(m.valueMinor, currency)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
