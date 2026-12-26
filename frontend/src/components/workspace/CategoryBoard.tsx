'use client';

import { useState } from 'react';
import { PLAN_CATEGORY_LABELS, type PlanCategory, type PlanItem } from '@event-platform/shared';
import { workspaceApi } from '@/lib/workspace-api';
import { PRICE_STATUS_LABELS, fieldText, parseAmount, suggestionKindFor } from '@/lib/workspace-format';
import { Amount } from './PlanBits';
import { PlanItemCard } from './PlanItemCard';
import { useWorkspace } from './WorkspaceContext';

function CompareTable({ items }: { items: readonly PlanItem[] }) {
  return (
    <div className="ws-compare">
      <table>
        <caption className="visually-hidden">Side-by-side comparison</caption>
        <thead>
          <tr><th scope="col">Option</th><th scope="col">From</th><th scope="col">Price</th><th scope="col">How it’s priced</th><th scope="col">Status</th><th scope="col">Notes</th></tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id}>
              <th scope="row">{i.title}</th>
              <td>{i.providerName ?? (i.source === 'CUSTOM' ? 'Arranged by you' : '—')}</td>
              <td><Amount price={i.price} /></td>
              <td>{i.price.status === 'AWAITING' ? (i.price.note ?? '—') : `${PRICE_STATUS_LABELS[i.price.status]}${i.price.lines.length > 1 ? ` · ${i.price.lines.length} lines` : ''}`}</td>
              <td>{i.status === 'SELECTED' ? 'My Choices' : 'Maybe'}{i.listingState === 'UNAVAILABLE' ? ' · unavailable' : ''}</td>
              <td>{i.notes ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AddCustomItem({ category }: { category: PlanCategory }) {
  const { workspace, can, save } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(0);
  const direct = can('plan:save');
  if (!direct && !can('suggestions:create')) return null;
  return (
    <details className="ws-card ws-more">
      <summary>Arranged something yourself? Add it</summary>
      <form
        key={key}
        className="ws-form"
        aria-label="Add your own item"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const title = fieldText(f, 'title');
          const amount = parseAmount(String(f.get('amount') ?? ''));
          if (!title) return setError('Say what it is.');
          if (Number.isNaN(amount)) return setError('Enter the amount as a number, or leave it blank if you don’t know it yet.');
          setError(null);
          const item = { source: 'CUSTOM' as const, category, title, subtitle: fieldText(f, 'subtitle'), amountMinor: amount, currency: workspace.currency, status: 'SAVED' as const, notes: fieldText(f, 'notes') };
          const r = direct
            ? await save(() => workspaceApi.addItem(workspace.id, item), { toast: `${title} added` })
            : await save(() => workspaceApi.suggest(workspace.id, { kind: suggestionKindFor(category), title: `Add ${title}`, proposal: { type: 'ADD_ITEM', item } }), { toast: 'Suggestion sent to the owner' });
          if (r) setKey((k) => k + 1);
        }}
      >
        <p className="ws-muted">For anything booked outside the platform, or a friend helping out. It’s marked as arranged by you; leave the amount blank if it isn’t known — it then shows as awaiting confirmation and isn’t counted.</p>
        <div className="ws-form__grid">
          <div className="field"><label htmlFor={`ct-${category}`}>What</label><input id={`ct-${category}`} name="title" maxLength={140} required /></div>
          <div className="field"><label htmlFor={`cs-${category}`}>Details <span className="ws-muted">(optional)</span></label><input id={`cs-${category}`} name="subtitle" maxLength={200} /></div>
          <div className="field"><label htmlFor={`ca-${category}`}>Amount in {workspace.currency} <span className="ws-muted">(optional)</span></label><input id={`ca-${category}`} name="amount" inputMode="decimal" /></div>
        </div>
        <div className="field"><label htmlFor={`cn-${category}`}>Notes <span className="ws-muted">(optional)</span></label><textarea id={`cn-${category}`} name="notes" maxLength={2000} /></div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="ws-form__actions"><button type="submit" className="button button--secondary">{direct ? 'Add to plan' : 'Suggest it'}</button></div>
      </form>
    </details>
  );
}

/** One category of My Planning: My Choices, Maybe, and a side-by-side comparison. */
export function CategoryBoard({ category, items }: { category: PlanCategory; items: readonly PlanItem[] }) {
  const [comparing, setComparing] = useState(false);
  const chosen = items.filter((i) => i.status === 'SELECTED');
  const saved = items.filter((i) => i.status === 'SAVED');
  const label = PLAN_CATEGORY_LABELS[category].toLowerCase();

  return (
    <>
      {items.length === 0 && (
        <div className="ws-empty">
          <h3>No {label} yet</h3>
          <p>Explore and add the exact option you like — its listed price comes with it. Keep alternatives in Maybe and compare before choosing.</p>
        </div>
      )}

      {chosen.length > 0 && (
        <section aria-labelledby={`chosen-${category}`} className="ws-stack">
          <h3 id={`chosen-${category}`} className="ws-card__title">My Choices</h3>
          <ul className="ws-items">{chosen.map((i) => <PlanItemCard key={i.id} item={i} chosenInCategory={chosen} />)}</ul>
        </section>
      )}

      {saved.length > 0 && (
        <section aria-labelledby={`saved-${category}`} className="ws-stack">
          <div className="ws-row ws-row--between">
            <h3 id={`saved-${category}`} className="ws-card__title">Maybe</h3>
            {items.length >= 2 && (
              <button type="button" className="button button--ghost button--small" aria-pressed={comparing} onClick={() => setComparing((c) => !c)}>
                {comparing ? 'Hide comparison' : 'Compare side by side'}
              </button>
            )}
          </div>
          {comparing && <CompareTable items={[...chosen, ...saved]} />}
          <ul className="ws-items">{saved.map((i) => <PlanItemCard key={i.id} item={i} chosenInCategory={chosen} />)}</ul>
        </section>
      )}

      <AddCustomItem category={category} />
    </>
  );
}
