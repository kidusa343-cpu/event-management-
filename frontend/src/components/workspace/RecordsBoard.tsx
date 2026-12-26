'use client';

import { useState } from 'react';
import { ATTACHMENT_MIME_TYPES, MANUAL_RECORD_KINDS, MAX_ATTACHMENT_BYTES, RECORD_KIND_LABELS, type RecordKind, type WorkspaceRecord } from '@event-platform/shared';
import { uploadFile, workspaceApi } from '@/lib/workspace-api';
import { fieldText, filesOf, shortDate } from '@/lib/workspace-format';
import { useWorkspace } from './WorkspaceContext';

interface ItemRef { id: string; title: string }

function AddRecord({ items }: { items: readonly ItemRef[] }) {
  const { workspace, save } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(0);
  return (
    <details className="ws-card ws-more">
      <summary>Add a record</summary>
      <form
        key={key}
        className="ws-form"
        aria-label="Add a record"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const title = fieldText(f, 'title');
          if (!title) return setError('Give the record a title.');
          const upload = filesOf(e.currentTarget, 'file')[0] ?? null;
          if (upload && (upload.size > MAX_ATTACHMENT_BYTES || !ATTACHMENT_MIME_TYPES.includes(upload.type as (typeof ATTACHMENT_MIME_TYPES)[number]))) return setError('Attach a PDF or a JPEG, PNG or WebP image of up to 5 MB.');
          setError(null);
          const r = await save(
            async () => {
              const fileId = upload ? (await uploadFile(workspace.id, upload)).id : null;
              return workspaceApi.addRecord(workspace.id, {
                kind: String(f.get('kind')) as (typeof MANUAL_RECORD_KINDS)[number],
                title,
                note: fieldText(f, 'note'),
                date: fieldText(f, 'date'),
                fileId,
                itemId: fieldText(f, 'itemId'),
              });
            },
            { toast: 'Record saved' },
          );
          if (r) setKey((k) => k + 1);
        }}
      >
        <div className="ws-form__grid">
          <div className="field">
            <label htmlFor="rec-kind">Type</label>
            <select id="rec-kind" name="kind" defaultValue="DOCUMENT">
              {MANUAL_RECORD_KINDS.map((k) => <option key={k} value={k}>{RECORD_KIND_LABELS[k]}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="rec-title">Title</label><input id="rec-title" name="title" maxLength={140} required /></div>
          <div className="field"><label htmlFor="rec-date">Date <span className="ws-muted">(optional)</span></label><input id="rec-date" name="date" type="date" /></div>
          {items.length > 0 && (
            <div className="field">
              <label htmlFor="rec-item">About <span className="ws-muted">(optional)</span></label>
              <select id="rec-item" name="itemId" defaultValue="">
                <option value="">Nothing specific</option>
                {items.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}
              </select>
            </div>
          )}
          <div className="field"><label htmlFor="rec-file">File <span className="ws-muted">(PDF or image, up to 5 MB)</span></label><input id="rec-file" name="file" type="file" accept={ATTACHMENT_MIME_TYPES.join(',')} /></div>
        </div>
        <div className="field"><label htmlFor="rec-note">Notes <span className="ws-muted">(optional — contact details, reference numbers…)</span></label><textarea id="rec-note" name="note" maxLength={4000} /></div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="ws-form__actions"><button type="submit" className="button button--primary button--small">Save record</button></div>
      </form>
    </details>
  );
}

export function RecordsBoard({ records, items }: { records: readonly WorkspaceRecord[]; items: readonly ItemRef[] }) {
  const { workspace, can, save } = useWorkspace();
  const [kind, setKind] = useState<RecordKind | null>(null);
  const kinds = [...new Set(records.map((r) => r.kind))];
  const shown = records.filter((r) => kind === null || r.kind === kind);
  const itemTitle = (id: string | null) => items.find((i) => i.id === id)?.title;

  return (
    <>
      {can('records:manage') && workspace.status === 'ACTIVE' && <AddRecord items={items} />}
      {kinds.length > 1 && (
        <div className="ws-row" role="group" aria-label="Show">
          <button type="button" className="chip" aria-pressed={kind === null} onClick={() => setKind(null)}>Everything</button>
          {kinds.map((k) => <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{RECORD_KIND_LABELS[k]}</button>)}
        </div>
      )}
      {records.length === 0 ? (
        <div className="ws-empty">
          <h3>No records yet</h3>
          <p>Keep contracts, receipts, invoices and vendor contacts here. Confirmations of real bookings and notices of price changes are added automatically.</p>
        </div>
      ) : (
        <ul className="ws-list">
          {shown.map((r) => (
            <li key={r.id} className="ws-card">
              <div className="ws-row ws-row--between">
                <div>
                  <p className="ws-row">
                    <span className={`status-pill status-pill--${r.kind === 'BOOKING_CONFIRMATION' ? 'confirmed' : r.kind === 'PRICE_CHANGE' ? 'pending' : 'neutral'}`}>{RECORD_KIND_LABELS[r.kind]}</span>
                    {r.system && <span className="ws-muted">Added automatically</span>}
                  </p>
                  <h4 className="ws-item__title">{r.title}</h4>
                  <p className="ws-muted">
                    {[r.date ? shortDate(r.date) : null, itemTitle(r.itemId), r.createdBy && !r.system ? `by ${r.createdBy.displayName}` : null].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {!r.system && can('records:manage') && (
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => {
                      if (window.confirm(`Delete “${r.title}”?`)) void save(async () => { await workspaceApi.removeRecord(workspace.id, r.id); return true; }, { toast: 'Record deleted' });
                    }}
                  >
                    Delete
                  </button>
                )}
              </div>
              {r.note && <p className="ws-idea__note">{r.note}</p>}
              {r.file && <a href={r.file.url} target="_blank" rel="noopener noreferrer" className="button button--ghost button--small">Open {r.file.name}</a>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
