import Link from 'next/link';
import { PLAN_CATEGORY_LABELS } from '@event-platform/shared';
import { AcceptPriceButton, LinkBooking, SuggestBudget, type OwnBooking } from '@/components/workspace/BudgetActions';
import { Amount } from '@/components/workspace/PlanBits';
import { myPlanningHref } from '@/lib/planning';
import { getPlan, getWorkspace, getWorkspaceBookings } from '@/lib/server-api';
import { formatPrice } from '@/lib/vendor-format';
import { AWAITING, PRICE_STATUS_LABELS } from '@/lib/workspace-format';
import { loadSection } from '@/lib/workspace-server';

export default async function BudgetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [plan, workspace] = await loadSection(id, () => Promise.all([getPlan(id), getWorkspace(id)]));
  const owner = workspace?.role === 'OWNER';
  const bookings: OwnBooking[] = owner ? await loadSection(id, () => getWorkspaceBookings(id)) : [];
  const b = plan.budget;
  const chosen = plan.items.filter((i) => i.status === 'SELECTED');
  const changed = plan.items.filter((i) => i.listingState === 'CHANGED' && i.pendingPrice);
  const spent = b.budget ? (b.selected.find((t) => t.currency === b.budget!.currency)?.totalMinor ?? 0) : 0;

  return (
    <>
      <div className="ws-head">
        <div>
          <h2>Budget</h2>
          <p>Totals use the exact prices listed on the marketplace for what you’ve chosen, recalculated whenever the plan changes. Anything without a confirmed price shows “{AWAITING}” and is never counted.</p>
        </div>
      </div>

      <div className="ws-grid">
        <section className="ws-card ws-span-6" aria-labelledby="chosen-total">
          <h3 id="chosen-total" className="ws-card__title">Chosen total</h3>
          {b.selected.length === 0 ? (
            <p className="ws-muted">{b.awaitingCount > 0 ? 'Everything chosen is still awaiting a confirmed price.' : 'Choose places and services to see a total.'}</p>
          ) : (
            b.selected.map((t) => (
              <div key={t.currency} className="ws-total">
                <p className="ws-total__amount">{formatPrice(t.totalMinor, t.currency)}</p>
                <dl className="ws-breakdown">
                  <div><dt>Listed prices</dt><dd>{formatPrice(t.listedMinor, t.currency)}</dd></div>
                  {t.extrasMinor > 0 && <div><dt>Extras and fees</dt><dd>{formatPrice(t.extrasMinor, t.currency)}</dd></div>}
                  {t.customMinor > 0 && <div><dt>Arranged by you</dt><dd>{formatPrice(t.customMinor, t.currency)}</dd></div>}
                  {t.bookedMinor > 0 && <div><dt>Agreed booking prices</dt><dd>{formatPrice(t.bookedMinor, t.currency)}</dd></div>}
                </dl>
              </div>
            ))
          )}
          {b.selected.length > 1 && <p className="ws-muted">Amounts in different currencies are shown separately, never added together.</p>}
          {b.awaitingCount > 0 && <p className="ws-amount--awaiting">{b.awaitingCount} chosen item{b.awaitingCount === 1 ? '' : 's'} awaiting confirmation — not counted.</p>}
          {b.unavailableCount > 0 && <p className="ws-alert ws-alert--danger">{b.unavailableCount} chosen listing{b.unavailableCount === 1 ? ' is' : 's are'} no longer available.</p>}
        </section>

        <section className="ws-card ws-span-6" aria-labelledby="budget-title">
          <h3 id="budget-title" className="ws-card__title">Your budget</h3>
          {b.budget ? (
            <>
              <p className="ws-total__amount">{formatPrice(b.budget.amountMinor, b.budget.currency)}</p>
              <meter className="ws-meter" min={0} max={b.budget.amountMinor} high={b.budget.amountMinor * 0.9} value={Math.min(spent, b.budget.amountMinor)} aria-label="Budget used" />
              <p className={b.budget.over ? 'ws-alert ws-alert--danger' : 'ws-muted'}>
                {b.budget.remainingMinor === null
                  ? `Your choices are priced in other currencies than ${b.budget.currency}.`
                  : b.budget.over
                    ? `Over budget by ${formatPrice(-b.budget.remainingMinor, b.budget.currency)}.`
                    : `${formatPrice(b.budget.remainingMinor, b.budget.currency)} left.`}
              </p>
            </>
          ) : (
            <p className="ws-muted">No budget set. It’s optional.</p>
          )}
          {owner && <Link prefetch={false} href={`/my-events/${id}/budget?edit=details`} className="button button--ghost button--small">{b.budget ? 'Change budget' : 'Set a budget'}</Link>}
          <SuggestBudget />
          {b.saved.count > 0 && (
            <p className="ws-muted">
              Saved alternatives ({b.saved.count}), not included: {b.saved.totals.length ? b.saved.totals.map((t) => formatPrice(t.totalMinor, t.currency)).join(' + ') : AWAITING}
            </p>
          )}
        </section>

        {changed.length > 0 && (
          <section className="ws-card ws-span-12" aria-labelledby="changes-title">
            <h3 id="changes-title" className="ws-card__title">Price changes to review</h3>
            <p className="ws-muted">These listings changed their price after you added them. Your saved price is used until the new one is accepted.</p>
            <ul className="ws-list">
              {changed.map((i) => (
                <li key={i.id} className="ws-row ws-row--between">
                  <span><strong>{i.title}</strong> <span className="ws-muted">· saved <Amount price={i.price} /> → now <Amount price={i.pendingPrice!} /></span></span>
                  <AcceptPriceButton item={i} />
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="ws-span-12" aria-labelledby="lines-title">
          <h3 id="lines-title" className="ws-card__title">My Choices</h3>
          {chosen.length === 0 ? (
            <p className="ws-empty">Nothing in My Choices yet. <Link prefetch={false} href={myPlanningHref(id)}>Open My Planning</Link></p>
          ) : (
            <div className="ws-table">
              <table>
                <thead><tr><th scope="col">Item</th><th scope="col">Category</th><th scope="col">Price type</th><th scope="col">Amount</th>{owner && <th scope="col">Booking</th>}</tr></thead>
                <tbody>
                  {chosen.map((i) => (
                    <tr key={i.id}>
                      <th scope="row">{i.title}{i.providerName ? <span className="ws-muted"> · {i.providerName}</span> : null}</th>
                      <td>{PLAN_CATEGORY_LABELS[i.category]}</td>
                      <td>{i.source === 'CUSTOM' ? 'Arranged by you' : PRICE_STATUS_LABELS[i.price.status]}{i.listingState === 'CHANGED' ? ' · new price pending' : ''}</td>
                      <td><Amount price={i.price} /></td>
                      {owner && (
                        <td>
                          {i.source === 'VENUE' ? (
                            <>
                              {i.booking && <span className="status-pill status-pill--confirmed">Booked</span>}
                              <LinkBooking item={i} bookings={bookings.filter((bk) => bk.venueName === i.title)} />
                            </>
                          ) : (
                            <span className="ws-muted">Not booked</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
