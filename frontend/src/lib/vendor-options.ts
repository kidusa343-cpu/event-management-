import {
  VENDOR_CATEGORY_INFO,
  bookablePackages,
  startingPrice,
  vendorOptionNoun,
  type VendorCategory,
  type VendorService,
} from '@event-platform/shared';
import { formatPriceWithUnit } from './vendor-format';

/**
 * A vendor's options — vehicles, menus, packages, rooms, equipment… — are what customers compare and
 * choose after opening the vendor. These helpers name, link, summarise and line them up.
 */
export type VendorOption = VendorService;

export const optionHref = (vendorSlug: string, optionSlug: string) => `/vendors/${vendorSlug}/${optionSlug}`;

/** "3 vehicles", "1 menu", "2 rooms". */
export const optionCountLabel = (category: VendorCategory, count: number) => `${count} ${vendorOptionNoun(category, count)}`;

/** "a vehicle", "an item". */
export function withArticle(noun: string): string {
  return `${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`;
}

/** The cheapest package that can actually be booked (vehicles are never hired by the hour). */
export const optionStartingPrice = (option: VendorOption, category: VendorCategory) => startingPrice(bookablePackages(category, option.packages));

export const otherOptions = (options: readonly VendorOption[], slug: string) => options.filter((o) => o.slug !== slug);

/** The option's calendar: the vendor's working days, notice and bookings, plus the option's own bookings. */

export interface OptionFact {
  label: string;
  value: string;
}

/**
 * The few facts that set options apart at a glance: how many it serves, then its first details
 * (luggage, bed, size…). A detail that only repeats the capacity is left out.
 */
export function optionFacts(option: VendorOption, capacityLabel: string | null, max = 3): OptionFact[] {
  const facts: OptionFact[] = [];
  if (capacityLabel && option.capacity !== null) {
    facts.push({ label: capacityLabel, value: `${option.capacity} ${capacityLabel.toLowerCase()}` });
  }
  for (const spec of option.specs) {
    if (facts.length >= max) break;
    if (capacityLabel && spec.label === capacityLabel && option.capacity !== null) continue;
    facts.push(spec);
  }
  return facts;
}

export interface ComparisonTable {
  columns: { slug: string; name: string }[];
  rows: { label: string; values: string[] }[];
}

const MISSING = '—';

/**
 * Options side by side: starting price, capacity, then every detail any of them lists, in the order
 * the vendor first lists it. A detail an option does not list shows as a dash.
 */
export function compareOptions(options: readonly VendorOption[], category: VendorCategory, currency: string, capacityLabel: string | null): ComparisonTable {
  const labels: string[] = [];
  for (const o of options) for (const s of o.specs) if (!labels.includes(s.label)) labels.push(s.label);

  const rows: ComparisonTable['rows'] = [
    {
      label: 'From',
      values: options.map((o) => {
        const price = optionStartingPrice(o, category);
        return price ? formatPriceWithUnit(price.amountMinor, price.unit, currency) : 'Price on request';
      }),
    },
  ];
  if (capacityLabel && !labels.includes(capacityLabel) && options.some((o) => o.capacity !== null)) {
    rows.push({ label: capacityLabel, values: options.map((o) => (o.capacity === null ? MISSING : `Up to ${o.capacity}`)) });
  }
  for (const label of labels) {
    rows.push({ label, values: options.map((o) => o.specs.find((s) => s.label === label)?.value ?? MISSING) });
  }
  return { columns: options.map((o) => ({ slug: o.slug, name: o.name })), rows };
}

/** Category wording for a vendor's options. */
export function optionWords(category: VendorCategory) {
  const [one, many] = VENDOR_CATEGORY_INFO[category].optionNoun;
  return { one, many, choose: `Choose ${withArticle(one)}`, compare: `Compare ${many}`, others: `Other ${many}` };
}
