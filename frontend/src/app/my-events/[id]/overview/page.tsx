import Link from 'next/link';
import { PLAN_CATEGORY_LABELS, SCHEDULE_KIND_LABELS, SUGGESTION_KIND_LABELS, type PlanCategory } from '@event-platform/shared';
import { CategoryCards } from '@/components/workspace/CategoryCards';
import { ChecklistCard } from '@/components/workspace/ChecklistCard';
import { Amount, SampleNote, SelectedTotals, WsImage } from '@/components/workspace/PlanBits';
import { workspaceMarketBase, marketLinks } from '@/lib/market-links';
import { getFlightService, getWorkspaceOverview } from '@/lib/server-api';
import { formatPrice } from '@/lib/vendor-format';
import { relativeTime, shortDate, timeOf } from '@/lib/workspace-format';
import { loadSection } from '@/lib/workspace-server';

const STEP_LABELS = { date: 'Date', place: 'Place', services: 'Services', budget: 'Budget', guests: 'Guests', tasks: 'Checklist' } as const;

export default async function OverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [o, flights] = await Promise.all([loadSection(id, () => getWorkspaceOverview(id)), getFlightService()]);
  const base = `/my-events/${id}`;
  const now = new Date();
  const b = o.budget;

  const counts: Partial<Record<PlanCategory, number>> = {};
  for (const item of o.selected) counts[item.category] = (counts[item.category] ?? 0) + 1;

  return (
    <div className="ws-grid">
      <CategoryCards workspaceId={id} counts={counts} airline={!!flights?.available} />
      <ChecklistCard workspaceId={id} summary={o.checklist} />
      {o.nextSteps.length > 0 && (
        <section className="ws-card ws-span-8" aria-labelledby="next-title">
          <h2 id="next-title" className="ws-card__title">Next steps</h2>
          <ul className="ws-list">
            {o.nextSteps.map((s) => (
              <li key={s.key} className="ws-row ws-row--between">
                <span>{s.title}</span>
                <Link prefetch={false} href={s.href} className="button button--ghost button--small button--arrow">Go</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={`ws-card ${o.nextSteps.length > 0 ? 'ws-span-4' : 'ws-span-12'}`} aria-labelledby="progress-title">
        <h2 id="progress-title" className="ws-card__title">Your progress</h2>
        <progress className="ws-progress" max={o.progress.total} value={o.progress.done} aria-label="Planning progress" />
        <p className="ws-muted">{o.progress.done} of {o.progress.total} planning steps</p>
        <ul className="ws-steps">
          {o.progress.steps.map((s) => <li key={s.key} data-done={s.done}>{STEP_LABELS[s.key]}</li>)}
        </ul>
      </section>

      <section className="ws-card ws-span-8" aria-labelledby="chosen-title">
        <h2 id="chosen-title" className="ws-card__title">My Choices so far</h2>
        {o.selected.length === 0 ? (
          <p className="ws-empty">Nothing chosen yet. Open a category above, pick the exact option and add it to My Choices.</p>
        ) : (
          <ul className="ws-list">
            {o.selected.map((item) => (
              <li key={item.id} className="ws-row">
                <span className="ws-thumb">{item.image && <WsImage url={item.image.url} alt="" sizes="72px" />}</span>
                <span className="ws-stack">
                  <strong>{item.title}</strong>
                  <span className="ws-muted">{PLAN_CATEGORY_LABELS[item.category]}{item.providerName ? ` · ${item.providerName}` : ''}{item.price.status === 'BOOKED' ? (item.flight?.sample ? ' · Test booking' : ' · Booked') : ''}</span>
                </span>
                <span className="ws-row ws-row--between"><Amount price={item.price} /></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="ws-card ws-span-4" aria-labelledby="total-title">
        <h2 id="total-title" className="ws-card__title">Current total</h2>
        <div className="ws-total">
          <SelectedTotals budget={b} />
          <SampleNote items={o.selected} />
          {b.awaitingCount > 0 && <p className="ws-amount--awaiting">+ {b.awaitingCount} awaiting confirmation (not counted)</p>}
          {b.budget && (
            <p className="ws-muted">
              Budget {formatPrice(b.budget.amountMinor, b.budget.currency)}
              {b.budget.remainingMinor !== null && (b.budget.over ? ` · over by ${formatPrice(-b.budget.remainingMinor, b.budget.currency)}` : ` · ${formatPrice(b.budget.remainingMinor, b.budget.currency)} left`)}
            </p>
          )}
          {o.priceAlerts > 0 && (
            <p className="ws-alert">{o.priceAlerts === 1 ? 'A listed price changed.' : `${o.priceAlerts} listed prices changed.`} Your saved prices are kept until you review them.</p>
          )}
        </div>
        <div className="ws-card__foot"><Link prefetch={false} href={`${base}/budget`} className="button button--ghost button--small">See the breakdown</Link></div>
      </section>

      {(o.upcoming.length > 0 || o.dueTasks.length > 0) && (
        <section className="ws-card ws-span-6" aria-labelledby="soon-title">
          <h2 id="soon-title" className="ws-card__title">Coming up</h2>
          <ul className="ws-list">
            {o.upcoming.map((e) => (
              <li key={e.id} className="ws-row ws-row--between">
                <span><strong>{e.title}</strong> <span className="ws-muted">· {SCHEDULE_KIND_LABELS[e.kind]}</span></span>
                <span className="ws-muted">{shortDate(e.startsAt)}{e.allDay ? '' : ` · ${timeOf(e.startsAt)}`}</span>
              </li>
            ))}
            {o.dueTasks.map((t) => (
              <li key={t.id} className="ws-row ws-row--between">
                <span><strong>{t.title}</strong> <span className="ws-muted">· task{t.assignee ? ` for ${t.assignee.displayName}` : ''}</span></span>
                <span className="ws-muted">{t.dueDate ? `due ${shortDate(t.dueDate)}` : ''}</span>
              </li>
            ))}
          </ul>
          <div className="ws-card__foot">
            <Link prefetch={false} href={`${base}/schedule`} className="button button--ghost button--small">Schedule</Link>
            <Link prefetch={false} href={`${base}/tasks`} className="button button--ghost button--small">Checklist</Link>
          </div>
        </section>
      )}

      {o.pendingSuggestions.length > 0 && (
        <section className="ws-card ws-span-6" aria-labelledby="sugg-title">
          <h2 id="sugg-title" className="ws-card__title">Suggestions waiting</h2>
          <ul className="ws-list">
            {o.pendingSuggestions.map((s) => (
              <li key={s.id} className="ws-row ws-row--between">
                <span>
                  <Link prefetch={false} href={`${base}/people/suggestions/${s.id}`}><strong>{s.title}</strong></Link>
                  <span className="ws-muted"> · {SUGGESTION_KIND_LABELS[s.kind]} from {s.author?.displayName ?? 'a former member'}</span>
                </span>
                {s.price && <Amount price={s.price} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="ws-card ws-span-12" aria-labelledby="quick-title">
        <h2 id="quick-title" className="visually-hidden">Quick actions</h2>
        <div className="ws-row">
          <Link prefetch={false} href={`${base}/explore`} className="button button--primary button--small">Find places & services</Link>
          {flights?.available && <Link prefetch={false} href={marketLinks(workspaceMarketBase(id)).flights} className="button button--ghost button--small">Find flights</Link>}
          <Link prefetch={false} href={`${base}/schedule`} className="button button--ghost button--small">Add to the schedule</Link>
          <Link prefetch={false} href={`${base}/ideas`} className="button button--ghost button--small">Save an idea</Link>
          <Link prefetch={false} href={`${base}/guests`} className="button button--ghost button--small">Guest list</Link>
          <Link prefetch={false} href={`${base}/people`} className="button button--ghost button--small">Invite people</Link>
          <Link prefetch={false} href="/notifications" className="button button--ghost button--small">Notifications</Link>
        </div>
        {o.recentActivity.length > 0 && (
          <details className="ws-more">
            <summary>Recent activity</summary>
            <ul className="ws-list">
              {o.recentActivity.map((a) => (
                <li key={a.id} className="ws-muted"><strong>{a.actor?.displayName ?? 'Former member'}</strong> — {a.summary} · {relativeTime(a.createdAt, now)}</li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </div>
  );
}
