import Link from 'next/link';
import { checklistSummary, type PlanCategory, type PlanItem } from '@event-platform/shared';
import { OutsideEvents } from '@/components/planning/OutsideEvents';
import { SupplierContacts } from '@/components/planning/SupplierContacts';
import { ChecklistCard } from '@/components/workspace/ChecklistCard';
import { SampleNote, SelectedTotals } from '@/components/workspace/PlanBits';
import { PlanItemCard } from '@/components/workspace/PlanItemCard';
import { EXPLORE_ORDER, exploreLabel, myPlanningHref, planningExploreHref } from '@/lib/planning';
import { getPlan, getTasks } from '@/lib/server-api';
import { formatPrice } from '@/lib/vendor-format';
import { CATEGORY_SLUGS } from '@/lib/workspace-format';
import { loadSection } from '@/lib/workspace-server';

function byCategory(items: readonly PlanItem[]): [PlanCategory, PlanItem[]][] {
  return EXPLORE_ORDER.flatMap((c) => {
    const inCategory = items.filter((i) => i.category === c);
    return inCategory.length ? [[c, inCategory] as [PlanCategory, PlanItem[]]] : [];
  });
}

/**
 * My Planning: the exact places and services the customer has picked — real photos, names, suppliers,
 * what is included and each price — with My Choices (counted in the total) kept apart from Maybe.
 */
export default async function MyPlanningPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [plan, tasks] = await loadSection(id, () => Promise.all([getPlan(id), getTasks(id)]));
  const choices = plan.items.filter((i) => i.status === 'SELECTED');
  const maybe = plan.items.filter((i) => i.status === 'SAVED');
  const planned = new Set(plan.items.map((i) => i.category));
  const notYet = EXPLORE_ORDER.filter((c) => !planned.has(c));
  const unconfirmed = choices.filter((i) => i.price.totalMinor === null);

  return (
    <>
      <p className="ws-muted">Everything you picked for this event. Only My Choices count toward the total; Maybe keeps alternatives aside. Booked items show their confirmed date.</p>

      <section className="ws-card ws-total ws-total--hero" aria-labelledby="plan-total" data-testid="planning-total">
        <h2 id="plan-total" className="ws-card__title">Total of My Choices</h2>
        <SelectedTotals budget={plan.budget} />
        <SampleNote items={choices} />
        <p className="ws-muted">
          {choices.length} {choices.length === 1 ? 'item' : 'items'} in My Choices, at their exact listed or booked prices.
          {unconfirmed.length > 0 && ` ${unconfirmed.length} ${unconfirmed.length === 1 ? 'price is' : 'prices are'} not confirmed yet and not counted.`}
        </p>
        {plan.budget.unavailableCount > 0 && (
          <p className="ws-muted">
            {plan.budget.unavailableCount} {plan.budget.unavailableCount === 1 ? 'listing is' : 'listings are'} no longer available, shown at the price saved when you chose {plan.budget.unavailableCount === 1 ? 'it' : 'them'}.
          </p>
        )}
        {plan.budget.budget && (
          <p className="ws-muted">
            Budget limit {formatPrice(plan.budget.budget.amountMinor, plan.budget.budget.currency)}
            {plan.budget.budget.remainingMinor !== null && (plan.budget.budget.over
              ? ` — over by ${formatPrice(-plan.budget.budget.remainingMinor, plan.budget.budget.currency)}`
              : ` — ${formatPrice(plan.budget.budget.remainingMinor, plan.budget.budget.currency)} left`)}
          </p>
        )}
        {plan.budget.saved.count > 0 && (
          <p className="ws-muted">
            Maybe: {plan.budget.saved.count} {plan.budget.saved.count === 1 ? 'item' : 'items'}
            {plan.budget.saved.totals.length > 0 ? ` (${plan.budget.saved.totals.map((t) => formatPrice(t.totalMinor, t.currency)).join(' + ')}, not counted)` : ' (not counted)'}
          </p>
        )}
      </section>

      <ChecklistCard workspaceId={id} summary={checklistSummary(tasks)} />

      <section aria-labelledby="my-choices" className="ws-stack ws-plan-list" data-list="choices">
        <h2 id="my-choices" className="ws-section-title">My Choices <span className="ws-section-title__count">{choices.length}</span></h2>
        {choices.length === 0 && <p className="ws-empty">Nothing in My Choices yet. Explore a category and add the exact option you want.</p>}
        {byCategory(choices).map(([c, items]) => (
          <div key={c} className="ws-stack" data-category={CATEGORY_SLUGS[c]}>
            <div className="ws-row ws-row--between">
              <h3 className="ws-card__title">{exploreLabel(c)}</h3>
              <Link prefetch={false} href={myPlanningHref(id, c)} className="button button--ghost button--small">Compare</Link>
            </div>
            <ul className="ws-items ws-items--cards">{items.map((i) => <PlanItemCard key={i.id} item={i} chosenInCategory={items} />)}</ul>
          </div>
        ))}
      </section>

      <SupplierContacts workspaceId={id} />

      <section aria-labelledby="maybe" className="ws-stack ws-plan-list" data-list="maybe">
        <h2 id="maybe" className="ws-section-title">Maybe <span className="ws-section-title__count">{maybe.length}</span> <span className="ws-muted">— not counted in the total</span></h2>
        {maybe.length === 0 && <p className="ws-empty">Nothing in Maybe. Use “Add to Maybe” to keep alternatives without counting them.</p>}
        {byCategory(maybe).map(([c, items]) => (
          <div key={c} className="ws-stack">
            <h3 className="ws-card__title">{exploreLabel(c)}</h3>
            <ul className="ws-items ws-items--cards">{items.map((i) => <PlanItemCard key={i.id} item={i} chosenInCategory={choices.filter((x) => x.category === c)} />)}</ul>
          </div>
        ))}
      </section>

      {notYet.length > 0 && (
        <section aria-labelledby="not-yet" className="ws-card">
          <h2 id="not-yet" className="ws-card__title">Still to plan</h2>
          <ul className="ws-chips">
            {notYet.map((c) => (
              <li key={c}><Link prefetch={false} href={planningExploreHref(id, c)} className="chip">{exploreLabel(c)}</Link></li>
            ))}
          </ul>
        </section>
      )}

      <OutsideEvents inEvent plannedHrefs={plan.items.map((i) => i.href)} />
    </>
  );
}
