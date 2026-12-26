'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PLAN_CATEGORY_LABELS, SCHEDULE_KIND_LABELS, SUGGESTION_KIND_LABELS, SUGGESTION_STATUS_LABELS, type SuggestionDetail } from '@event-platform/shared';
import { formatPrice } from '@/lib/vendor-format';
import { workspaceApi } from '@/lib/workspace-api';
import { dayOf, fieldText, relativeTime, timeOf } from '@/lib/workspace-format';
import { PriceDetails, WsImage } from './PlanBits';
import { STATUS_TONE } from './SuggestionInbox';
import { useWorkspace } from './WorkspaceContext';
import { inWorkspaceHref, workspaceMarketBase } from '@/lib/market-links';

const EVENT_LABELS: Readonly<Record<SuggestionDetail['history'][number]['kind'], string>> = {
  CREATED: 'suggested this',
  REVISED: 'revised the suggestion',
  COMMENTED: 'commented',
  APPROVED: 'approved',
  DECLINED: 'declined',
  CHANGES_REQUESTED: 'asked for changes',
  WITHDRAWN: 'withdrew the suggestion',
  APPLY_FAILED: 'could not apply it',
};

/** What approving would do, in words. */
export function describeProposal(s: Pick<SuggestionDetail, 'proposal' | 'subject'>): string | null {
  const p = s.proposal;
  if (!p) return null;
  const subject = s.subject?.title ?? 'this item';
  switch (p.type) {
    case 'ADD_ITEM':
      return `Add ${subject}${s.subject?.category ? ` to ${PLAN_CATEGORY_LABELS[s.subject.category]}` : ''}${p.item.status === 'SELECTED' ? ' as chosen' : ' as saved'}.`;
    case 'SELECT_ITEM':
      return `Choose ${subject}.`;
    case 'REMOVE_ITEM':
      return `Remove ${subject} from the plan.`;
    case 'SCHEDULE_ENTRY':
      return `Add “${p.entry.title}” (${SCHEDULE_KIND_LABELS[p.entry.kind]}) on ${dayOf(p.entry.startsAt)}${p.entry.allDay ? '' : ` at ${timeOf(p.entry.startsAt)}`}${p.entry.location ? `, ${p.entry.location}` : ''} to the schedule.`;
    case 'TASK':
      return `Add the task “${p.task.title}”.`;
    case 'BUDGET':
      return `Set the budget to ${formatPrice(p.budgetMinor, p.currency)}.`;
    case 'IDEA':
      return `Mark the idea “${subject}” as selected.`;
  }
}

export function SuggestionThread({ suggestion: s }: { suggestion: SuggestionDetail }) {
  const { workspace, userId, can, save } = useWorkspace();
  const [revising, setRevising] = useState(false);
  const [commentKey, setCommentKey] = useState(0);
  const open = s.status === 'PENDING' || s.status === 'CHANGES_REQUESTED';
  const mine = s.author?.id === userId;
  const effect = describeProposal(s);
  const now = new Date();

  async function decide(form: HTMLFormElement, decision: 'APPROVE' | 'DECLINE' | 'REQUEST_CHANGES') {
    const note = fieldText(new FormData(form), 'note') ?? undefined;
    const toast = { APPROVE: effect ? 'Approved and added to the plan' : 'Approved', DECLINE: 'Declined', REQUEST_CHANGES: 'Changes requested' }[decision];
    await save(() => workspaceApi.decide(workspace.id, s.id, decision, s.version, note), { toast });
  }

  return (
    <article className="ws-grid">
      <div className="ws-span-8 ws-stack">
        <header className="ws-stack">
          <p className="ws-row">
            <span className={`status-pill status-pill--${STATUS_TONE[s.status]}`}>{SUGGESTION_STATUS_LABELS[s.status]}</span>
            <span className="ws-muted">{SUGGESTION_KIND_LABELS[s.kind]} · from {s.author ? (mine ? 'you' : s.author.displayName) : 'a former member'} · {relativeTime(s.createdAt, now)}</span>
          </p>
          <h2 className="ws-title">{s.title}</h2>
        </header>

        {s.subject && (
          <div className="ws-item">
            <div className="ws-item__media">{s.subject.image ? <WsImage url={s.subject.image.url} alt={s.subject.image.alt} sizes="160px" /> : <span className="ws-item__placeholder" aria-hidden="true">{s.subject.title.slice(0, 1)}</span>}</div>
            <div className="ws-item__body">
              <h3 className="ws-item__title">{s.subject.href ? <Link prefetch={false} href={inWorkspaceHref(s.subject.href, workspaceMarketBase(workspace.id))}>{s.subject.title}</Link> : s.subject.title}</h3>
              {s.subject.subtitle && <p className="ws-muted">{s.subject.subtitle}</p>}
              {s.price && <PriceDetails price={s.price} label="Listed price when suggested" />}
            </div>
          </div>
        )}
        {!s.subject && s.price && <PriceDetails price={s.price} label="Proposed" />}

        {s.description && <p className="ws-idea__note">{s.description}</p>}
        {s.reason && <p><strong>Why:</strong> {s.reason}</p>}
        {effect && (
          <p className="notice">
            <strong>If approved:</strong> {effect} Approving never books or pays for anything.
          </p>
        )}
        {s.attachments.length > 0 && (
          <ul className="ws-list" aria-label="Attachments">
            {s.attachments.map((a) => (
              <li key={a.id}>
                <a href={a.url} target="_blank" rel="noopener noreferrer">{a.name}</a> <span className="ws-muted">· {(a.sizeBytes / 1024).toFixed(0)} KB</span>
              </li>
            ))}
          </ul>
        )}
        {s.decisionNote && <p className="ws-alert"><strong>{s.decidedBy?.displayName ?? 'Owner'}:</strong> {s.decisionNote}</p>}

        <section aria-labelledby="discussion-title" className="ws-stack">
          <h3 id="discussion-title" className="ws-card__title">Discussion</h3>
          {s.comments.length === 0 && <p className="ws-muted">No comments yet.</p>}
          <ul className="ws-thread">
            {s.comments.map((c) => (
              <li key={c.id}>
                <p className="ws-muted"><strong>{c.author?.displayName ?? 'Former member'}</strong> · {relativeTime(c.createdAt, now)}</p>
                <p className="ws-idea__note">{c.body}</p>
              </li>
            ))}
          </ul>
          {can('comments:create') && workspace.status === 'ACTIVE' && (
            <form
              key={commentKey}
              className="ws-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const body = fieldText(new FormData(e.currentTarget), 'body');
                if (body && (await save(() => workspaceApi.comment(workspace.id, s.id, body)))) setCommentKey((k) => k + 1);
              }}
            >
              <div className="field"><label htmlFor="comment-body">Add a comment</label><textarea id="comment-body" name="body" maxLength={2000} required /></div>
              <div className="ws-form__actions"><button type="submit" className="button button--secondary button--small">Comment</button></div>
            </form>
          )}
        </section>
      </div>

      <aside className="ws-span-4 ws-stack">
        {open && can('suggestions:decide') && (
          <form className="ws-card ws-form" aria-label="Decision" onSubmit={(e) => e.preventDefault()}>
            <h3 className="ws-card__title">Your decision</h3>
            <div className="field"><label htmlFor="decision-note">Note <span className="ws-muted">(optional)</span></label><textarea id="decision-note" name="note" maxLength={2000} /></div>
            <div className="ws-form__actions">
              <button type="button" className="button button--primary button--small" onClick={(e) => void decide(e.currentTarget.form!, 'APPROVE')}>Approve</button>
              <button type="button" className="button button--secondary button--small" onClick={(e) => void decide(e.currentTarget.form!, 'REQUEST_CHANGES')}>Request changes</button>
              <button type="button" className="button button--ghost button--small" onClick={(e) => void decide(e.currentTarget.form!, 'DECLINE')}>Decline</button>
            </div>
          </form>
        )}
        {open && !can('suggestions:decide') && <p className="ws-muted">Waiting for {workspace.owner.displayName} to decide.</p>}
        {open && mine && (
          <div className="ws-card ws-stack">
            {s.status === 'CHANGES_REQUESTED' && <p className="ws-alert">Changes were requested. Revise it and it goes back for a decision.</p>}
            {revising ? (
              <form
                className="ws-form"
                aria-label="Revise suggestion"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const r = await save(() => workspaceApi.revise(workspace.id, s.id, { title: fieldText(f, 'title') ?? s.title, description: fieldText(f, 'description'), reason: fieldText(f, 'reason'), version: s.version }), { toast: 'Suggestion revised' });
                  if (r) setRevising(false);
                }}
              >
                <div className="field"><label htmlFor="rv-title">Title</label><input id="rv-title" name="title" defaultValue={s.title} maxLength={140} /></div>
                <div className="field"><label htmlFor="rv-desc">Details</label><textarea id="rv-desc" name="description" defaultValue={s.description ?? ''} maxLength={4000} /></div>
                <div className="field"><label htmlFor="rv-reason">Why</label><input id="rv-reason" name="reason" defaultValue={s.reason ?? ''} maxLength={2000} /></div>
                <div className="ws-form__actions">
                  <button type="submit" className="button button--primary button--small">Save and resubmit</button>
                  <button type="button" className="button button--ghost button--small" onClick={() => setRevising(false)}>Cancel</button>
                </div>
              </form>
            ) : (
              <div className="ws-row">
                <button type="button" className="button button--secondary button--small" onClick={() => setRevising(true)}>Revise</button>
                <button type="button" className="button button--ghost button--small" onClick={() => void save(() => workspaceApi.withdraw(workspace.id, s.id, s.version), { toast: 'Suggestion withdrawn' })}>Withdraw</button>
              </div>
            )}
          </div>
        )}
        <section className="ws-card" aria-labelledby="history-title">
          <h3 id="history-title" className="ws-card__title">History</h3>
          <ul className="ws-thread">
            {s.history.map((h) => (
              <li key={h.id} data-kind={h.kind}>
                <strong>{h.actor?.displayName ?? 'Former member'}</strong> {EVENT_LABELS[h.kind]} · <span className="ws-muted">{relativeTime(h.createdAt, now)}</span>
                {h.note && <p className="ws-idea__note">{h.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </article>
  );
}
