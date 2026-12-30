import { VENDOR_CATEGORY_INFO, type VendorSummary } from '@event-platform/shared';
import type { ShowcaseItem } from '@/components/ShowcaseCarousel';
import { marketLinks } from './market-links';
import { formatStartingPrice } from './vendor-format';

/** A vendor as a card of the 3D showcase carousel. */
export function vendorShowcaseItem(v: VendorSummary, base = ''): ShowcaseItem {
  return {
    id: v.id,
    href: marketLinks(base).vendor(v.slug),
    name: v.name,
    image: v.coverImage,
    country: v.country,
    eyebrow: `${VENDOR_CATEGORY_INFO[v.category].label} · ${v.city}`,
    tagline: v.tagline,
    meta: `${formatStartingPrice(v.startingPrice, v.currency)}`,
    cta: 'View vendor',
  };
}
