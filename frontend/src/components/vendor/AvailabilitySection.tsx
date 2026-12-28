'use client';

import Link from 'next/link';
import type { VendorListing, VenueListing } from '@event-platform/shared';
import { WEEK, optionNoun, vendorLinks } from '@/lib/business';
import { vendorDays, venueHours, type DayHoursDraft } from '@/lib/listing-draft';
import { Icon } from './Icon';
import { Panel, SectionForm, useSectionForm, type EditorHandle } from './editor-form';
import { PillGroup, SelectField, TextField } from './fields';

const DAYS = WEEK.map((w) => ({ value: w.day as number, label: w.short, long: w.long }));

/** Single dates and booking periods live on the calendar; this part only holds the standing rules. */
function CalendarHint({ href, children }: { href: string; children: string }) {
  return (
    <div className="vd-card vd-hint">
      <span className="vd-seal"><Icon name="calendar" /></span>
      <p>{children}</p>
      <Link prefetch={false} href={href} className="button button--ghost button--small">Open the calendar</Link>
    </div>
  );
}

export function VendorDays({ listing, editor }: { listing: VendorListing; editor: EditorHandle }) {
  const state = useSectionForm({ listing, section: 'availability', editor, ...vendorDays });
  const { draft: d, set, errors } = state;
  return (
    <SectionForm label="Availability" editor={editor} state={state}>
      <Panel title="Your working week" hint="Customers cannot book on the other days.">
        <PillGroup label="Days you take bookings" options={DAYS} value={d.workingDays} error={errors['workingDays']} onChange={(v) => set('workingDays', v)} />
        <TextField label="Notice you need" suffix="days" inputMode="numeric" hint="How long before the date a customer must book. Use 0 for the same day." value={d.leadTimeDays} error={errors['leadTimeDays']} onChange={(v) => set('leadTimeDays', v)} />
      </Panel>
      <CalendarHint href={vendorLinks.calendar(listing.id)}>{`Days off, bookings and each ${optionNoun(listing.category)[0]}’s own dates are on your calendar.`}</CalendarHint>
    </SectionForm>
  );
}

const PAUSES = [0, 15, 30, 45, 60, 90, 120, 180, 240].map((m) => ({ value: String(m), label: m === 0 ? 'None' : m < 60 ? `${m} minutes` : m === 60 ? '1 hour' : `${m / 60} hours` }));
const pauses = (current: string) => (PAUSES.some((p) => p.value === current) ? PAUSES : [...PAUSES, { value: current, label: `${current} minutes` }]);

export function VenueHours({ listing, editor }: { listing: VenueListing; editor: EditorHandle }) {
  const state = useSectionForm({ listing, section: 'availability', editor, ...venueHours });
  const { draft: d, set, errors } = state;
  const change = (day: number, next: Partial<DayHoursDraft>) => set('hours', d.hours.map((h) => (h.day === day ? { ...h, ...next } : h)));
  const open = d.hours.filter((h) => h.open);
  const first = open[0];
  return (
    <SectionForm label="Availability" editor={editor} state={state}>
      <Panel title="Opening hours" hint="A closing time after midnight, such as 02:00, belongs to the same evening."
        action={first && open.length > 1 && (
          <button type="button" className="button button--ghost button--small" onClick={() => set('hours', d.hours.map((h) => ({ ...h, from: first.from, to: first.to })))}>
            Same hours as {WEEK.find((w) => w.day === first.day)!.long}
          </button>
        )}>
        {errors['openingHours'] && <p className="field-error">{errors['openingHours']}</p>}
        <ul className="vd-hours">
          {d.hours.map((h) => {
            const { long } = WEEK.find((w) => w.day === h.day)!;
            const at = open.findIndex((o) => o.day === h.day);
            return (
              <li key={h.day} data-open={h.open || undefined}>
                <label className="vd-choice">
                  <input type="checkbox" className="visually-hidden" checked={h.open} onChange={(e) => change(h.day, { open: e.target.checked })} />
                  <span>{long}</span>
                </label>
                {h.open ? (
                  <span className="vd-hours__times">
                    <input type="time" aria-label={`${long} opens`} value={h.from} aria-invalid={!!errors[`openingHours.${at}.openMinute`]} onChange={(e) => change(h.day, { from: e.target.value })} />
                    <span aria-hidden="true">to</span>
                    <input type="time" aria-label={`${long} closes`} value={h.to} aria-invalid={!!errors[`openingHours.${at}.closeMinute`]} onChange={(e) => change(h.day, { to: e.target.value })} />
                  </span>
                ) : <span className="field-hint">Closed</span>}
                {h.open && (errors[`openingHours.${at}.openMinute`] ?? errors[`openingHours.${at}.closeMinute`]) && <p className="field-error">{errors[`openingHours.${at}.openMinute`] ?? errors[`openingHours.${at}.closeMinute`]}</p>}
              </li>
            );
          })}
        </ul>
      </Panel>
      <Panel title="Room to breathe" hint="Time you need around each event. Nothing else can be booked then.">
        <div className="vd-fields vd-fields--3">
          <TextField label="Notice you need" suffix="days" inputMode="numeric" value={d.leadTimeDays} error={errors['leadTimeDays']} onChange={(v) => set('leadTimeDays', v)} />
          <SelectField label="Preparing before" value={d.before} options={pauses(d.before)} error={errors['bufferBeforeMinutes']} onChange={(v) => set('before', v)} />
          <SelectField label="Clearing after" value={d.after} options={pauses(d.after)} error={errors['bufferAfterMinutes']} onChange={(v) => set('after', v)} />
        </div>
      </Panel>
      <CalendarHint href={vendorLinks.calendar(listing.id)}>Days off, bookings, and the hours of your morning, lunch, dinner and full-day periods are on your calendar.</CalendarHint>
    </SectionForm>
  );
}
