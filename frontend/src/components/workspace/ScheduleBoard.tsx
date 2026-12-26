'use client';

import { useMemo, useState } from 'react';
import { SCHEDULE_KINDS, SCHEDULE_KIND_LABELS, type ScheduleEntry, type ScheduleKind } from '@event-platform/shared';
import { workspaceApi } from '@/lib/workspace-api';
import { dayOf, fieldText, timeOf, toIso } from '@/lib/workspace-format';
import { useWorkspace } from './WorkspaceContext';

interface ItemRef { id: string; title: string }

const dateKey = (iso: string) => iso.slice(0, 10);

function EntryForm({ entry, items, onDone }: { entry?: ScheduleEntry; items: readonly ItemRef[]; onDone: () => void }) {
  const { workspace, can, save } = useWorkspace();
  const [allDay, setAllDay] = useState(entry?.allDay ?? false);
  const [error, setError] = useState<string | null>(null);
  const direct = can('schedule:edit');
  const prefix = entry?.id ?? 'new';

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const title = fieldText(f, 'title');
    const date = fieldText(f, 'date');
    const start = allDay ? null : fieldText(f, 'start');
    const end = allDay ? null : fieldText(f, 'end');
    const remind = fieldText(f, 'remind');
    if (!title || !date) return setError('Give it a title and a date.');
    if (!allDay && !start) return setError('Add a start time, or mark it as all day.');
    const startsAt = toIso(date, start);
    const endsAt = end ? toIso(fieldText(f, 'endDate') ?? date, end) : null;
    if (endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) return setError('The end must be after the start.');
    setError(null);
    const body = {
      title,
      kind: String(f.get('kind')) as ScheduleKind,
      startsAt,
      endsAt,
      allDay,
      location: fieldText(f, 'location'),
      notes: fieldText(f, 'notes'),
      itemId: fieldText(f, 'itemId'),
      remindAt: remind ? new Date(`${remind}:00Z`).toISOString() : null,
    };
    const r = entry
      ? await save(() => workspaceApi.updateEntry(workspace.id, entry.id, { ...body, version: entry.version }), { toast: 'Schedule updated' })
      : direct
        ? await save(() => workspaceApi.addEntry(workspace.id, body), { toast: `${title} added to the schedule` })
        : await save(() => workspaceApi.suggest(workspace.id, { kind: 'SCHEDULE', title: `Add “${title}” to the schedule`, proposal: { type: 'SCHEDULE_ENTRY', entry: body } }), { toast: 'Suggestion sent to the owner' });
    if (r) onDone();
  }

  return (
    <form className="ws-card ws-form" onSubmit={onSubmit} aria-label={entry ? `Edit ${entry.title}` : 'Add to the schedule'} noValidate>
      <div className="ws-form__grid">
        <div className="field"><label htmlFor={`${prefix}-title`}>What</label><input id={`${prefix}-title`} name="title" defaultValue={entry?.title ?? ''} maxLength={140} required /></div>
        <div className="field">
          <label htmlFor={`${prefix}-kind`}>Kind</label>
          <select id={`${prefix}-kind`} name="kind" defaultValue={entry?.kind ?? 'ACTIVITY'}>
            {SCHEDULE_KINDS.map((k) => <option key={k} value={k}>{SCHEDULE_KIND_LABELS[k]}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor={`${prefix}-date`}>Date</label><input id={`${prefix}-date`} name="date" type="date" defaultValue={entry ? dateKey(entry.startsAt) : (workspace.startDate ?? '')} required /></div>
        {!allDay && (
          <>
            <div className="field"><label htmlFor={`${prefix}-start`}>Starts</label><input id={`${prefix}-start`} name="start" type="time" defaultValue={entry && !entry.allDay ? timeOf(entry.startsAt) : ''} /></div>
            <div className="field"><label htmlFor={`${prefix}-end`}>Ends <span className="ws-muted">(optional)</span></label><input id={`${prefix}-end`} name="end" type="time" defaultValue={entry?.endsAt ? timeOf(entry.endsAt) : ''} /></div>
            <div className="field"><label htmlFor={`${prefix}-endDate`}>End date <span className="ws-muted">(if another day)</span></label><input id={`${prefix}-endDate`} name="endDate" type="date" defaultValue={entry?.endsAt && dateKey(entry.endsAt) !== dateKey(entry.startsAt) ? dateKey(entry.endsAt) : ''} /></div>
          </>
        )}
        <div className="field"><label htmlFor={`${prefix}-location`}>Where <span className="ws-muted">(optional)</span></label><input id={`${prefix}-location`} name="location" defaultValue={entry?.location ?? ''} maxLength={200} /></div>
        {items.length > 0 && (
          <div className="field">
            <label htmlFor={`${prefix}-item`}>Linked to <span className="ws-muted">(optional)</span></label>
            <select id={`${prefix}-item`} name="itemId" defaultValue={entry?.itemId ?? ''}>
              <option value="">Nothing</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}
            </select>
          </div>
        )}
        <div className="field"><label htmlFor={`${prefix}-remind`}>Remind me <span className="ws-muted">(optional)</span></label><input id={`${prefix}-remind`} name="remind" type="datetime-local" defaultValue={entry?.remindAt ? entry.remindAt.slice(0, 16) : ''} /></div>
      </div>
      <label className="checkbox"><input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> All day</label>
      <div className="field"><label htmlFor={`${prefix}-notes`}>Notes <span className="ws-muted">(optional)</span></label><textarea id={`${prefix}-notes`} name="notes" defaultValue={entry?.notes ?? ''} maxLength={2000} /></div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="ws-form__actions">
        <button type="submit" className="button button--primary button--small">{entry ? 'Save' : direct ? 'Add to schedule' : 'Suggest it'}</button>
        <button type="button" className="button button--ghost button--small" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

function Calendar({ entries, anchor }: { entries: readonly ScheduleEntry[]; anchor: string }) {
  const { workspace } = useWorkspace();
  const [month, setMonth] = useState(() => anchor.slice(0, 7));
  const [y, m] = month.split('-').map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7; // weeks start on Monday
  const days = Array.from({ length: 42 }, (_, i) => new Date(Date.UTC(y, m - 1, 1 - lead + i)));
  const byDay = new Map<string, ScheduleEntry[]>();
  for (const e of entries) byDay.set(dateKey(e.startsAt), [...(byDay.get(dateKey(e.startsAt)) ?? []), e]);
  const shift = (delta: number) => setMonth(new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7));
  const inEvent = (d: string) => !!workspace.startDate && d >= workspace.startDate && d <= (workspace.endDate ?? workspace.startDate);

  return (
    <section aria-label="Calendar" className="ws-stack">
      <div className="ws-row ws-row--between">
        <button type="button" className="button button--ghost button--small" onClick={() => shift(-1)}>Previous month</button>
        <h3 className="ws-card__title" aria-live="polite">{new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(first)}</h3>
        <button type="button" className="button button--ghost button--small" onClick={() => shift(1)}>Next month</button>
      </div>
      <div className="ws-calendar" role="grid">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="ws-calendar__head" role="columnheader">{d}</div>)}
        {days.map((d) => {
          const key = d.toISOString().slice(0, 10);
          const list = byDay.get(key) ?? [];
          return (
            <div key={key} className="ws-calendar__day" role="gridcell" data-outside={d.getUTCMonth() !== m - 1} data-event={inEvent(key)} aria-label={`${dayOf(d.toISOString())}${list.length ? `, ${list.length} planned` : ''}`}>
              <span className="ws-calendar__num">{d.getUTCDate()}</span>
              {list.length > 0 && (
                <ul>{list.map((e) => <li key={e.id} title={e.title}>{e.allDay ? '' : `${timeOf(e.startsAt)} `}{e.title}</li>)}</ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** The schedule as a day-by-day timeline (default) or a month calendar. */
export function ScheduleBoard({ entries, items }: { entries: readonly ScheduleEntry[]; items: readonly ItemRef[] }) {
  const { workspace, can, save, notify } = useWorkspace();
  const [view, setView] = useState<'timeline' | 'calendar'>('timeline');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const days = useMemo(() => {
    const map = new Map<string, ScheduleEntry[]>();
    for (const e of [...entries].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) map.set(dateKey(e.startsAt), [...(map.get(dateKey(e.startsAt)) ?? []), e]);
    return [...map.entries()];
  }, [entries]);
  const canAdd = can('schedule:edit') || can('suggestions:create');
  const itemTitle = (id: string | null) => items.find((i) => i.id === id)?.title;

  async function remove(e: ScheduleEntry) {
    const ok = await save(async () => { await workspaceApi.removeEntry(workspace.id, e.id); return true; });
    if (ok) notify(`Removed ${e.title}`, () => workspaceApi.restoreEntry(workspace.id, e.id));
  }

  return (
    <div className="ws-stack">
      <div className="ws-row ws-row--between">
        <div className="ws-row" role="group" aria-label="View">
          <button type="button" className="chip" aria-pressed={view === 'timeline'} onClick={() => setView('timeline')}>Timeline</button>
          <button type="button" className="chip" aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>Calendar</button>
        </div>
        {canAdd && !adding && (
          <button type="button" className="button button--primary button--small" onClick={() => setAdding(true)}>{can('schedule:edit') ? 'Add to schedule' : 'Suggest a schedule entry'}</button>
        )}
      </div>
      {adding && <EntryForm items={items} onDone={() => setAdding(false)} />}

      {entries.length === 0 && !adding && (
        <div className="ws-empty">
          <h3>Nothing scheduled yet</h3>
          <p>Add the moments that matter — ceremony, dinner, a vendor’s arrival, the drive to the airport, a payment deadline. Each can have its own time and place.</p>
        </div>
      )}

      {view === 'calendar' && entries.length > 0 && <Calendar entries={entries} anchor={workspace.startDate ?? entries[0]!.startsAt} />}

      {view === 'timeline' && days.length > 0 && (
        <div className="ws-timeline">
          {days.map(([day, list]) => (
            <section key={day} aria-label={dayOf(`${day}T00:00:00Z`)}>
              <h3 className="ws-day__title">{dayOf(`${day}T00:00:00Z`)}</h3>
              <ol className="ws-entries">
                {list.map((e) =>
                  editing === e.id ? (
                    <li key={e.id}><EntryForm entry={e} items={items} onDone={() => setEditing(null)} /></li>
                  ) : (
                    <li key={e.id} className="ws-entry" data-kind={e.kind}>
                      <span className="ws-entry__time">{e.allDay ? 'All day' : timeOf(e.startsAt)}{e.endsAt ? <span className="ws-muted"> – {timeOf(e.endsAt)}</span> : null}</span>
                      <div className="ws-stack">
                        <p className="ws-entry__title">{e.title}</p>
                        <p className="ws-muted">
                          {SCHEDULE_KIND_LABELS[e.kind]}
                          {e.location ? ` · ${e.location}` : ''}
                          {itemTitle(e.itemId) ? ` · ${itemTitle(e.itemId)}` : ''}
                          {e.remindAt ? ` · reminder ${new Date(e.remindAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })}` : ''}
                        </p>
                        {e.notes && <p className="ws-idea__note">{e.notes}</p>}
                      </div>
                      {can('schedule:edit') && (
                        <span className="ws-row">
                          <button type="button" className="link-button" onClick={() => setEditing(e.id)}>Edit</button>
                          <button type="button" className="link-button" onClick={() => void remove(e)}>Remove</button>
                        </span>
                      )}
                    </li>
                  ),
                )}
              </ol>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
