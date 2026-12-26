'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ATTACHMENT_MIME_TYPES, MAX_ATTACHMENT_BYTES, SUGGESTION_KINDS, SUGGESTION_KIND_LABELS, SUGGESTION_STATUS_LABELS, type Suggestion, type SuggestionKind, type SuggestionStatus } from '@event-platform/shared';
import { uploadFile, workspaceApi } from '@/lib/workspace-api';
import { fieldText, filesOf, relativeTime } from '@/lib/workspace-format';
import { Amount, WsImage } from './PlanBits';
import { useWorkspace } from './WorkspaceContext';

export const STATUS_TONE: Readonly<Record<SuggestionStatus, 'pending' | 'confirmed' | 'declined' | 'neutral'>> = {
  PENDING: 'pending',
  CHANGES_REQUESTED: 'pending',
  APPROVED: 'confirmed',
  DECLINED: 'declined',
  WITHDRAWN: 'neutral',
};

/** A free-form suggestion (an idea, an activity, a note) with optional attachments. */
function NewSuggestion({ onDone }: { onDone: () => void }) {
  const { workspace, save } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="ws-card ws-form"
      aria-label="New suggestion"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const title = fieldText(f, 'title');
        if (!title) return setError('Give your suggestion a title.');
        const files = filesOf(e.currentTarget, 'files');
        if (files.length > 5) return setError('Attach up to 5 files.');
        if (files.some((x) => x.size > MAX_ATTACHMENT_BYTES || !ATTACHMENT_MIME_TYPES.includes(x.type as (typeof ATTACHMENT_MIME_TYPES)[number]))) return setError('Attach JPEG, PNG or WebP photos or PDFs of up to 5 MB.');
        setError(null);
        const r = await save(
          async () => {
            const attachmentIds = [];
            for (const file of files) attachmentIds.push((await uploadFile(workspace.id, file)).id);
            return workspaceApi.suggest(workspace.id, {
              kind: String(f.get('kind')) as SuggestionKind,
              title,
              description: fieldText(f, 'description'),
              reason: fieldText(f, 'reason'),
              ...(attachmentIds.length ? { attachmentIds } : {}),
            });
          },
          { toast: 'Suggestion sent to the owner' },
        );
        if (r) onDone();
      }}
    >
      <p className="ws-muted">To suggest a specific place or service with its exact price, use “Suggest” on it in My Planning or on the marketplace.</p>
      <div className="ws-form__grid">
        <div className="field"><label htmlFor="sg-title">Suggestion</label><input id="sg-title" name="title" maxLength={140} required /></div>
        <div className="field">
          <label htmlFor="sg-kind">About</label>
          <select id="sg-kind" name="kind" defaultValue="GENERAL">
            {SUGGESTION_KINDS.map((k) => <option key={k} value={k}>{SUGGESTION_KIND_LABELS[k]}</option>)}
          </select>
        </div>
      </div>
      <div className="field"><label htmlFor="sg-desc">Details <span className="ws-muted">(optional)</span></label><textarea id="sg-desc" name="description" maxLength={4000} /></div>
      <div className="field"><label htmlFor="sg-reason">Why <span className="ws-muted">(optional)</span></label><input id="sg-reason" name="reason" maxLength={2000} /></div>
      <div className="field"><label htmlFor="sg-files">Attachments <span className="ws-muted">(optional, photos or PDF)</span></label><input id="sg-files" name="files" type="file" multiple accept={ATTACHMENT_MIME_TYPES.join(',')} /></div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="ws-form__actions">
        <button type="submit" className="button button--primary button--small">Send suggestion</button>
        <button type="button" className="button button--ghost button--small" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

export function SuggestionInbox({ suggestions }: { suggestions: readonly Suggestion[] }) {
  const { workspace, can } = useWorkspace();
  const [filter, setFilter] = useState<'open' | 'decided' | 'all'>('open');
  const [writing, setWriting] = useState(false);
  const open = (s: Suggestion) => s.status === 'PENDING' || s.status === 'CHANGES_REQUESTED';
  const shown = suggestions.filter((s) => (filter === 'all' ? true : filter === 'open' ? open(s) : !open(s)));
  const now = new Date();

  return (
    <section className="ws-stack" aria-labelledby="inbox-title">
      <div className="ws-row ws-row--between">
        <h3 id="inbox-title" className="ws-card__title">Suggestions</h3>
        {can('suggestions:create') && workspace.status === 'ACTIVE' && !writing && (
          <button type="button" className="button button--primary button--small" onClick={() => setWriting(true)}>Suggest something</button>
        )}
      </div>
      {writing && <NewSuggestion onDone={() => setWriting(false)} />}
      <div className="ws-row" role="group" aria-label="Show">
        {(['open', 'decided', 'all'] as const).map((f) => (
          <button key={f} type="button" className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {{ open: `Open (${suggestions.filter(open).length})`, decided: 'Decided', all: 'All' }[f]}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="ws-empty">{filter === 'open' ? 'No open suggestions.' : 'Nothing here yet.'}</p>
      ) : (
        <ul className="ws-list">
          {shown.map((s) => (
            <li key={s.id} className="ws-suggestion">
              <span className="ws-thumb">{s.subject?.image && <WsImage url={s.subject.image.url} alt="" sizes="72px" />}</span>
              <div className="ws-stack">
                <p className="ws-suggestion__title"><Link prefetch={false} href={`/my-events/${workspace.id}/people/suggestions/${s.id}`}>{s.title}</Link></p>
                <p className="ws-muted">
                  {SUGGESTION_KIND_LABELS[s.kind]} · {s.author?.displayName ?? 'Former member'} · {relativeTime(s.createdAt, now)}
                  {s.commentCount ? ` · ${s.commentCount} comment${s.commentCount === 1 ? '' : 's'}` : ''}
                </p>
                {s.price && <p>Listed price <Amount price={s.price} /></p>}
              </div>
              <span className={`status-pill status-pill--${STATUS_TONE[s.status]}`}>{SUGGESTION_STATUS_LABELS[s.status]}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
