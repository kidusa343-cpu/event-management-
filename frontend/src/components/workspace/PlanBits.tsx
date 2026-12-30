import type { BudgetSummaryDto, PlanItem } from '@event-platform/shared';
import { Picture } from '@/components/Picture';
import { formatPrice } from '@/lib/vendor-format';
import { AWAITING, PRICE_STATUS_LABELS, itemBadges, priceText } from '@/lib/workspace-format';

type ItemPrice = PlanItem['price'];

/** A marketplace photo through the optimiser, or an uploaded workspace image as-is. */
export function WsImage({ url, alt, sizes, className }: { url: string; alt: string; sizes: string; className?: string }) {
  if (url.startsWith('/api/')) return <img src={url} alt={alt} loading="lazy" decoding="async" className={className} />;
  return <Picture src={url} alt={alt} sizes={sizes} {...(className ? { className } : {})} />;
}

export function Amount({ price }: { price: Pick<ItemPrice, 'status' | 'currency' | 'totalMinor'> }) {
  const text = priceText(price);
  return <span className={text === AWAITING ? 'ws-amount ws-amount--awaiting' : 'ws-amount'}>{text}</span>;
}

/** Itemised price: base, each extra and fee on its own line, and how the figure was obtained. */
export function PriceDetails({ price, label = 'Price', totalLabel = PRICE_STATUS_LABELS[price.status] }: { price: ItemPrice; label?: string; totalLabel?: string }) {
  if (price.status === 'AWAITING' || price.totalMinor === null || !price.currency) {
    return (
      <dl className="ws-item__price" aria-label={label}>
        <div className="ws-item__total"><dt>{label}</dt><dd><Amount price={price} /></dd></div>
        {price.note && <p className="ws-muted">{price.note}</p>}
      </dl>
    );
  }
  const currency = price.currency;
  return (
    <dl className="ws-item__price" aria-label={label}>
      {price.lines.length > 1 &&
        price.lines.map((l, i) => (
          <div key={`${l.kind}-${i}`}>
            <dt>{l.label}{l.detail ? <span className="ws-muted"> · {l.detail}</span> : null}</dt>
            <dd>{formatPrice(l.amountMinor, currency)}</dd>
          </div>
        ))}
      <div className="ws-item__total">
        <dt>{totalLabel}</dt>
        <dd>{formatPrice(price.totalMinor, currency)}</dd>
      </div>
    </dl>
  );
}

export function ItemBadges({ item }: { item: PlanItem }) {
  return (
    <p className="ws-badges">
      {itemBadges(item).map((b) => (
        <span key={b.label} className={`status-pill status-pill--${b.tone}`}>{b.label}</span>
      ))}
    </p>
  );
}

/** Chosen totals, one line per currency (never summed across currencies). */
export function SelectedTotals({ budget }: { budget: BudgetSummaryDto }) {
  if (budget.selected.length === 0) {
    return <p className="ws-total__amount">{budget.awaitingCount > 0 ? AWAITING : formatPrice(0, budget.budget?.currency ?? 'ETB')}</p>;
  }
  return (
    <div className="ws-stack">
      {budget.selected.map((t) => (
        <p key={t.currency} className="ws-total__amount">{formatPrice(t.totalMinor, t.currency)}</p>
      ))}
    </div>
  );
}

/** Under a total of My Choices that a sample flight is part of. */
export function SampleNote({ items }: { items: readonly Pick<PlanItem, 'status' | 'flight'>[] }) {
  if (!items.some((i) => i.status === 'SELECTED' && i.flight?.sample)) return null;
  return <p className="ws-muted"><strong>Includes a sample flight price for testing, not a real one.</strong></p>;
}
