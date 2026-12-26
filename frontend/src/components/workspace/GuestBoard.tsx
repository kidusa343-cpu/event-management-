'use client';

import { useState } from 'react';
import { GUEST_GROUP_PRESETS, GUEST_RSVPS, ROUTES, apiPath, type Guest, type GuestRsvp } from '@event-platform/shared';
import { workspaceApi } from '@/lib/workspace-api';
import { fieldText, filesOf } from '@/lib/workspace-format';
import { useWorkspace } from './WorkspaceContext';

interface GuestList {
  guests: Guest[];
  summary: { invited: number; attending: number; declined: number; pending: number; expectedAttendance: number; total: number };
  groups: string[];
}

const RSVP_LABELS: Readonly<Record<GuestRsvp, string>> = { PENDING: 'No reply yet', ATTENDING: 'Attending', DECLINED: 'Not coming', MAYBE: 'Maybe' };

function GuestForm({ guest, groups, onDone }: { guest?: Guest; groups: readonly string[]; onDone: () => void }) {
  const { workspace, save } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  const p = guest?.id ?? 'new';
  const groupOptions = [...new Set([...GUEST_GROUP_PRESETS, ...groups])];

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = fieldText(f, 'name');
    const plusOnes = Number(fieldText(f, 'plusOnes') ?? '0');
    if (!name) return setError('Add the guest’s name.');
    if (!Number.isInteger(plusOnes) || plusOnes < 0 || plusOnes > 20) return setError('Plus-ones must be between 0 and 20.');
    setError(null);
    const body = {
      name,
      email: fieldText(f, 'email'),
      phone: fieldText(f, 'phone'),
      group: fieldText(f, 'group'),
      plusOnes,
      dietary: fieldText(f, 'dietary'),
      notes: fieldText(f, 'notes'),
    };
    const r = guest
      ? await save(() => workspaceApi.updateGuest(workspace.id, guest.id, { ...body, version: guest.version }), { toast: 'Guest saved' })
      : await save(() => workspaceApi.addGuest(workspace.id, body), { toast: `${name} added` });
    if (r) onDone();
  }

  return (
    <form className="ws-card ws-form" onSubmit={onSubmit} aria-label={guest ? `Edit ${guest.name}` : 'Add a guest'} noValidate>
      <div className="ws-form__grid">
        <div className="field"><label htmlFor={`${p}-name`}>Name</label><input id={`${p}-name`} name="name" defaultValue={guest?.name ?? ''} maxLength={120} required /></div>
        <div className="field">
          <label htmlFor={`${p}-group`}>Group <span className="ws-muted">(optional)</span></label>
          <input id={`${p}-group`} name="group" list={`${p}-groups`} defaultValue={guest?.group ?? ''} maxLength={60} />
          <datalist id={`${p}-groups`}>{groupOptions.map((g) => <option key={g} value={g} />)}</datalist>
        </div>
        <div className="field"><label htmlFor={`${p}-email`}>Email <span className="ws-muted">(optional)</span></label><input id={`${p}-email`} name="email" type="email" defaultValue={guest?.email ?? ''} maxLength={254} /></div>
        <div className="field"><label htmlFor={`${p}-phone`}>Phone <span className="ws-muted">(optional)</span></label><input id={`${p}-phone`} name="phone" type="tel" defaultValue={guest?.phone ?? ''} placeholder="+251 9…" /></div>
        <div className="field"><label htmlFor={`${p}-plus`}>Plus-ones</label><input id={`${p}-plus`} name="plusOnes" inputMode="numeric" defaultValue={guest?.plusOnes ?? 0} /></div>
        <div className="field"><label htmlFor={`${p}-diet`}>Dietary needs <span className="ws-muted">(optional)</span></label><input id={`${p}-diet`} name="dietary" defaultValue={guest?.dietary ?? ''} maxLength={300} /></div>
      </div>
      <div className="field"><label htmlFor={`${p}-notes`}>Notes <span className="ws-muted">(optional)</span></label><textarea id={`${p}-notes`} name="notes" defaultValue={guest?.notes ?? ''} maxLength={1000} /></div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="ws-form__actions">
        <button type="submit" className="button button--primary button--small">{guest ? 'Save' : 'Add guest'}</button>
        <button type="button" className="button button--ghost button--small" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

function ImportGuests() {
  const { workspace, save, notify } = useWorkspace();
  const [result, setResult] = useState<{ added: number; skipped: number; errors: { line: number; message: string }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <details className="ws-card ws-more">
      <summary>Import from a spreadsheet</summary>
      <form
        className="ws-form"
        aria-label="Import guests"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const file = filesOf(e.currentTarget, 'file')[0];
          const pasted = fieldText(f, 'csv');
          const csv = file ? await file.text() : pasted;
          if (!csv) return setError('Choose a CSV file or paste the rows.');
          if (csv.length > 90_000) return setError('That file is too large. Import up to 2,000 guests at a time.');
          setError(null);
          const r = await save(() => workspaceApi.importGuests(workspace.id, csv));
          if (r) {
            setResult(r);
            notify(`Imported ${r.added} guest${r.added === 1 ? '' : 's'}`);
          }
        }}
      >
        <p className="ws-muted">Save your sheet as CSV with a header row. Recognised columns: name, email, phone, group, plus ones, dietary, notes. Guests already on the list (same email) are skipped.</p>
        <div className="field"><label htmlFor="imp-file">CSV file</label><input id="imp-file" name="file" type="file" accept=".csv,text/csv" /></div>
        <div className="field"><label htmlFor="imp-csv">…or paste rows</label><textarea id="imp-csv" name="csv" placeholder={'name,email,group\nSara Bekele,sara@example.com,Family'} /></div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="ws-form__actions"><button type="submit" className="button button--secondary button--small">Import</button></div>
        {result && (
          <div className="notice" role="status">
            <p>Added {result.added}{result.skipped ? `, skipped ${result.skipped} already on the list` : ''}.</p>
            {result.errors.length > 0 && (
              <ul>{result.errors.slice(0, 10).map((er) => <li key={er.line}>Line {er.line}: {er.message}</li>)}</ul>
            )}
          </div>
        )}
      </form>
    </details>
  );
}

function GuestRow({ guest, groups }: { guest: Guest; groups: readonly string[] }) {
  const { workspace, can, save } = useWorkspace();
  const [editing, setEditing] = useState(false);
  const manage = can('guests:manage');
  const set = (body: { rsvp?: GuestRsvp; invitationStatus?: 'NOT_INVITED' | 'INVITED' }) =>
    void save(() => workspaceApi.updateGuest(workspace.id, guest.id, { ...body, version: guest.version }));

  if (editing) {
    return (
      <tr>
        <td colSpan={7}><GuestForm guest={guest} groups={groups} onDone={() => setEditing(false)} /></td>
      </tr>
    );
  }
  return (
    <tr>
      <th scope="row">
        {guest.name}
        {(guest.email || guest.phone) && <span className="ws-muted"><br />{[guest.email, guest.phone].filter(Boolean).join(' · ')}</span>}
      </th>
      <td>{guest.group ?? '—'}</td>
      <td>
        {manage ? (
          <>
            <label className="visually-hidden" htmlFor={`inv-${guest.id}`}>Invitation for {guest.name}</label>
            <select id={`inv-${guest.id}`} value={guest.invitationStatus} onChange={(e) => set({ invitationStatus: e.target.value as 'NOT_INVITED' | 'INVITED' })}>
              <option value="NOT_INVITED">Not invited yet</option>
              <option value="INVITED">Invited</option>
            </select>
          </>
        ) : guest.invitationStatus === 'INVITED' ? 'Invited' : 'Not invited yet'}
      </td>
      <td>
        {manage ? (
          <>
            <label className="visually-hidden" htmlFor={`rsvp-${guest.id}`}>Attendance of {guest.name}</label>
            <select id={`rsvp-${guest.id}`} value={guest.rsvp} onChange={(e) => set({ rsvp: e.target.value as GuestRsvp })}>
              {GUEST_RSVPS.map((r) => <option key={r} value={r}>{RSVP_LABELS[r]}</option>)}
            </select>
          </>
        ) : RSVP_LABELS[guest.rsvp]}
      </td>
      <td>{guest.plusOnes || '—'}</td>
      <td>{guest.dietary ?? '—'}</td>
      <td>
        {manage && (
          <span className="ws-row">
            <button type="button" className="link-button" onClick={() => setEditing(true)}>Edit</button>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                if (window.confirm(`Remove ${guest.name} from the guest list?`)) void save(async () => { await workspaceApi.removeGuest(workspace.id, guest.id); return true; }, { toast: `${guest.name} removed` });
              }}
            >
              Remove
            </button>
          </span>
        )}
      </td>
    </tr>
  );
}

export function GuestBoard({ list }: { list: GuestList }) {
  const { workspace, can } = useWorkspace();
  const [adding, setAdding] = useState(false);
  const [group, setGroup] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const manage = can('guests:manage');
  const s = list.summary;
  const q = query.trim().toLowerCase();
  const shown = list.guests.filter((g) => (group === null || g.group === group) && (!q || g.name.toLowerCase().includes(q) || g.email?.toLowerCase().includes(q)));

  return (
    <div className="ws-stack">
      {s.total > 0 && (
        <dl className="ws-stats">
          <div><dt>On the list</dt><dd>{s.total}</dd></div>
          <div><dt>Invited</dt><dd>{s.invited}</dd></div>
          <div><dt>Attending</dt><dd>{s.attending}</dd></div>
          <div><dt>Not coming</dt><dd>{s.declined}</dd></div>
          <div><dt>Expected, with plus-ones</dt><dd>{s.expectedAttendance}</dd></div>
        </dl>
      )}
      {manage && (
        <div className="ws-row">
          {!adding && <button type="button" className="button button--primary button--small" onClick={() => setAdding(true)}>Add a guest</button>}
          {s.total > 0 && <a className="button button--ghost button--small" href={apiPath(ROUTES.workspaces.guestExport(workspace.id))} download>Export CSV</a>}
        </div>
      )}
      {adding && <GuestForm groups={list.groups} onDone={() => setAdding(false)} />}
      {manage && <ImportGuests />}

      {s.total === 0 ? (
        <div className="ws-empty">
          <h3>No guests yet</h3>
          <p>{manage ? 'Add guests one at a time or import your list. Group them — family, friends, colleagues — and track who’s coming.' : 'The guest list is empty for now.'}</p>
        </div>
      ) : (
        <>
          <div className="ws-row ws-row--between">
            <div className="ws-row" role="group" aria-label="Groups">
              <button type="button" className="chip" aria-pressed={group === null} onClick={() => setGroup(null)}>Everyone</button>
              {list.groups.map((g) => <button key={g} type="button" className="chip" aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>)}
            </div>
            <div className="field">
              <label className="visually-hidden" htmlFor="guest-q">Search guests</label>
              <input id="guest-q" type="search" placeholder="Search guests" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>
          <div className="ws-table">
            <table>
              <thead>
                <tr><th scope="col">Guest</th><th scope="col">Group</th><th scope="col">Invitation</th><th scope="col">Attendance</th><th scope="col">Plus-ones</th><th scope="col">Dietary</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr>
              </thead>
              <tbody>{shown.map((g) => <GuestRow key={g.id} guest={g} groups={list.groups} />)}</tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
