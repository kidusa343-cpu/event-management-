import Link from 'next/link';
import type { VendorCategory, VendorSummary } from '@event-platform/shared';
import { formatStartingPrice } from '@/lib/vendor-format';
import { marketLinks } from '@/lib/market-links';
import { CATEGORY_PRESENTATION } from '@/lib/vendors';
import { Picture } from './Picture';
import { Reveal } from './Reveal';

const MAX_ITEMS = 9;

/**
 * Category-specific gallery of signature services: a menu mosaic for food, a filmstrip of vehicles or
 * rooms, a portfolio wall for decorators and photographers, a catalogue for rentals. Services are
 * taken from each vendor in turn so one vendor does not fill the wall; each opens that option's page.
 */
export function CategoryShowcase({ category, vendors, base = '' }: { category: VendorCategory; vendors: VendorSummary[]; base?: string }) {
  const queues = vendors.map((v) => v.highlights.filter((h) => h.image).map((h) => ({ vendor: v, highlight: h })));
  const items: { vendor: VendorSummary; highlight: VendorSummary['highlights'][number] }[] = [];
  for (let round = 0; items.length < MAX_ITEMS && queues.some((q) => q.length > round); round++) {
    for (const q of queues) if (q[round] && items.length < MAX_ITEMS) items.push(q[round]!);
  }
  if (items.length === 0) return null;
  const { showcase } = CATEGORY_PRESENTATION[category];
  const id = `showcase-${category.toLowerCase()}`;

  return (
    <Reveal className="container section" aria-labelledby={id}>
      <header className="section__header">
        <p className="eyebrow">{showcase.eyebrow}</p>
        <h2 id={id} className="section__title">{showcase.title}</h2>
      </header>
      <ul className="showcase stagger" data-variant={showcase.variant}>
        {items.map(({ vendor, highlight }, i) => (
          <li key={`${vendor.id}-${highlight.name}`} className="showcase__item">
            <Link prefetch={false} href={marketLinks(base).option(vendor.slug, highlight.slug)} className="showcase__link">
              <Picture src={highlight.image!.url} alt={highlight.image!.alt} className="showcase__image"
                sizes={showcase.variant === 'fleet' ? '(max-width: 768px) 84vw, 560px' : i === 0 && showcase.variant === 'menu' ? '(max-width: 768px) 92vw, 50vw' : '(max-width: 768px) 92vw, 33vw'} />
              <span className="showcase__caption">
                <span className="showcase__name">{highlight.name}</span>
                <span className="showcase__vendor">{vendor.name}</span>
                <span className="showcase__price">{formatStartingPrice(highlight.startingPrice, vendor.currency)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Reveal>
  );
}
