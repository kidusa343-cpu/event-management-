/**
 * What is typed in the listing editor (text, as people write it) and what the API stores (integers in
 * minor units, minutes and basis points), and the way between the two. Nothing here guesses: text that
 * is not a number becomes NaN, which the shared schemas refuse with a message for that field.
 */
import {
  COUNTRY_CITIES,
  LISTING_COUNTRIES,
  LISTING_FORMS,
  amountToInput,
  type ExtraUnit,
  type ListingCountry,
  type ListingOption,
  type ListingOptionInput,
  type PriceUnit,
  type UpdateVendorListing,
  type UpdateVenueListing,
  type VendorCategory,
  type VendorListing,
  type VenueListing,
} from '@event-platform/shared';
import { WEEK, basisPointsToPercent, minuteToTime, parseWhole, percentToBasisPoints, requireAmount, requireWhole, timeToMinute } from './business';
import type { PhotoInput } from './business-api';

let rows = 0;
/** A stable React key for a row that has no id yet. Only used after something was added in the browser. */
export const rowKey = () => `new-${(rows += 1)}`;
const text = (n: number | null) => (n === null ? '' : String(n));
const time = (value: string, after?: number) => timeToMinute(value, after) ?? Number.NaN;

// ── Details ──────────────────────────────────────────────────────────────────────────────────────

export interface PlaceDraft {
  city: string;
  region: string;
  country: string;
  timezone: string;
  currency: string;
}
const placeOf = (l: PlaceDraft): PlaceDraft => ({ city: l.city, region: l.region === l.city ? '' : l.region, country: l.country, timezone: l.timezone, currency: l.currency });
/** Search looks at the region too, so it is never left pointing at the previous city. */
const placeBody = (d: PlaceDraft) => ({ city: d.city, region: d.region.trim() || d.city, country: d.country as UpdateVenueListing['country'] & string, timezone: d.timezone, currency: d.currency as UpdateVenueListing['currency'] & string });

/** Cities offered while typing, so everyone writes a place the same way. */
export const citiesOf = (country: string): readonly string[] => COUNTRY_CITIES[country as ListingCountry] ?? [];

/** The country with its own time zone; the currency follows only while nothing is priced. */
export function withCountry<T extends PlaceDraft>(d: T, name: string, priced: boolean): T {
  const known = LISTING_COUNTRIES.find((c) => c.name === name);
  return { ...d, country: name, ...(known ? { timezone: known.timezone, ...(priced ? {} : { currency: known.currency }) } : {}) };
}

export interface VendorDetailsDraft extends PlaceDraft {
  name: string;
  tagline: string;
  description: string;
  serviceAreas: string[];
  tags: string[];
  features: string[];
}
export const vendorDetails = {
  toDraft: (l: VendorListing): VendorDetailsDraft => ({ ...placeOf(l), name: l.name, tagline: l.tagline, description: l.description, serviceAreas: l.serviceAreas, tags: l.tags, features: l.features }),
  toBody: (d: VendorDetailsDraft): UpdateVendorListing => ({ ...placeBody(d), name: d.name, tagline: d.tagline, description: d.description, serviceAreas: d.serviceAreas, tags: d.tags, features: d.features }),
};

export interface SpaceDraft {
  key: string;
  id?: string;
  name: string;
  setting: 'INDOOR' | 'OUTDOOR';
  areaSqm: string;
  capacityBanquet: string;
  capacityStanding: string;
  capacityTheatre: string;
}
export const newSpace = (): SpaceDraft => ({ key: rowKey(), name: '', setting: 'INDOOR', areaSqm: '', capacityBanquet: '', capacityStanding: '', capacityTheatre: '' });

export interface VenueDetailsDraft extends PlaceDraft {
  name: string;
  tagline: string;
  description: string;
  venueCategory: VenueListing['venueCategory'];
  setting: VenueListing['setting'];
  address: string;
  maxCapacity: string;
  eventTypes: VenueListing['eventTypes'];
  facilities: string[];
  accessibility: string[];
  parkingAvailable: boolean;
  parkingSpaces: string;
  parkingDetails: string;
  spaces: SpaceDraft[];
}
const area = (value: string) => (/^\d{1,6}(\.\d{1,2})?$/.test(value.trim()) ? Number(value) : Number.NaN);
export const venueDetails = {
  toDraft: (l: VenueListing): VenueDetailsDraft => ({
    ...placeOf(l),
    name: l.name,
    tagline: l.tagline,
    description: l.description,
    venueCategory: l.venueCategory,
    setting: l.setting,
    address: l.address,
    maxCapacity: l.maxCapacity !== null && l.maxCapacity > 1 ? String(l.maxCapacity) : '',
    eventTypes: l.eventTypes,
    facilities: l.facilities,
    accessibility: l.accessibility,
    parkingAvailable: l.parkingAvailable,
    parkingSpaces: text(l.parkingSpaces),
    parkingDetails: l.parkingDetails,
    spaces: l.spaces.map((s) => ({ key: s.id, id: s.id, name: s.name, setting: s.setting, areaSqm: String(s.areaSqm), capacityBanquet: text(s.capacityBanquet), capacityStanding: text(s.capacityStanding), capacityTheatre: text(s.capacityTheatre) })),
  }),
  toBody: (d: VenueDetailsDraft): UpdateVenueListing => ({
    ...placeBody(d),
    name: d.name,
    tagline: d.tagline,
    description: d.description,
    venueCategory: d.venueCategory,
    setting: d.setting,
    address: d.address,
    // Blank is allowed while drafting: the checklist asks for it before publishing.
    ...(d.maxCapacity.trim() === '' ? {} : { maxCapacity: requireWhole(d.maxCapacity) }),
    eventTypes: d.eventTypes,
    facilities: d.facilities,
    accessibility: d.accessibility,
    parkingAvailable: d.parkingAvailable,
    parkingSpaces: d.parkingAvailable ? parseWhole(d.parkingSpaces) : null,
    parkingDetails: d.parkingAvailable ? d.parkingDetails : '',
    spaces: d.spaces.map((s) => ({
      ...(s.id ? { id: s.id } : {}),
      name: s.name,
      setting: s.setting,
      areaSqm: area(s.areaSqm),
      capacityBanquet: parseWhole(s.capacityBanquet),
      capacityStanding: parseWhole(s.capacityStanding),
      capacityTheatre: parseWhole(s.capacityTheatre),
    })),
  }),
};

// ── Venue prices ─────────────────────────────────────────────────────────────────────────────────

export interface RateDraft {
  key: string;
  label: string;
  days: number[];
  start: string;
  end: string;
  percent: string;
}
export interface FeeDraft {
  key: string;
  label: string;
  kind: 'FIXED' | 'PERCENT';
  amount: string;
  percent: string;
}
export interface VenuePricesDraft {
  rate: string;
  tax: string;
  deposit: string;
  rates: RateDraft[];
  fees: FeeDraft[];
}
export const newRate = (): RateDraft => ({ key: rowKey(), label: 'Weekend evenings', days: [5, 6], start: '18:00', end: '00:00', percent: '125' });
export const newFee = (): FeeDraft => ({ key: rowKey(), label: '', kind: 'FIXED', amount: '', percent: '' });

export const venuePrices = {
  toDraft: (l: VenueListing): VenuePricesDraft => ({
    rate: l.hourlyRateMinor > 0 ? amountToInput(l.hourlyRateMinor) : '',
    tax: basisPointsToPercent(l.taxBasisPoints),
    deposit: basisPointsToPercent(l.depositBasisPoints),
    rates: l.pricingRules.map((r, i) => ({ key: `rate-${i}`, label: r.label, days: r.daysOfWeek, start: minuteToTime(r.startMinute), end: minuteToTime(r.endMinute), percent: basisPointsToPercent(r.rateBasisPoints) })),
    fees: l.fees.map((f, i) => ({ key: `fee-${i}`, label: f.label, kind: f.kind, amount: f.kind === 'FIXED' ? amountToInput(f.amountMinor) : '', percent: f.kind === 'PERCENT' ? basisPointsToPercent(f.basisPoints) : '' })),
  }),
  toBody: (d: VenuePricesDraft): UpdateVenueListing => ({
    hourlyRateMinor: requireAmount(d.rate),
    taxBasisPoints: percentToBasisPoints(d.tax || '0'),
    depositBasisPoints: percentToBasisPoints(d.deposit || '0'),
    pricingRules: d.rates.map((r) => {
      const startMinute = time(r.start);
      return { label: r.label, daysOfWeek: r.days, startMinute, endMinute: time(r.end, startMinute), rateBasisPoints: percentToBasisPoints(r.percent) };
    }),
    fees: d.fees.map((f) => (f.kind === 'FIXED' ? { kind: 'FIXED' as const, label: f.label, amountMinor: requireAmount(f.amount) } : { kind: 'PERCENT' as const, label: f.label, basisPoints: percentToBasisPoints(f.percent) })),
  }),
};

// ── Availability rules (single dates are switched on the calendar) ───────────────────────────────

export interface VendorDaysDraft {
  workingDays: number[];
  leadTimeDays: string;
}
export const vendorDays = {
  toDraft: (l: VendorListing): VendorDaysDraft => ({ workingDays: l.workingDays, leadTimeDays: String(l.leadTimeDays) }),
  toBody: (d: VendorDaysDraft): UpdateVendorListing => ({ workingDays: [...d.workingDays].sort((a, b) => a - b), leadTimeDays: requireWhole(d.leadTimeDays) }),
};

export interface DayHoursDraft {
  day: number;
  open: boolean;
  from: string;
  to: string;
}
export interface VenueHoursDraft {
  hours: DayHoursDraft[];
  leadTimeDays: string;
  before: string;
  after: string;
}
const USUAL_HOURS = { from: '08:00', to: '23:00' };
export const venueHours = {
  toDraft: (l: VenueListing): VenueHoursDraft => ({
    hours: WEEK.map(({ day }) => {
      const h = l.openingHours.find((o) => o.dayOfWeek === day);
      return { day, open: h !== undefined, from: h ? minuteToTime(h.openMinute) : USUAL_HOURS.from, to: h ? minuteToTime(h.closeMinute) : USUAL_HOURS.to };
    }),
    leadTimeDays: String(l.leadTimeDays),
    before: String(l.bufferBeforeMinutes),
    after: String(l.bufferAfterMinutes),
  }),
  toBody: (d: VenueHoursDraft): UpdateVenueListing => ({
    openingHours: d.hours
      .filter((h) => h.open)
      .map((h) => {
        const openMinute = time(h.from);
        return { dayOfWeek: h.day, openMinute, closeMinute: time(h.to, openMinute) };
      }),
    leadTimeDays: requireWhole(d.leadTimeDays),
    bufferBeforeMinutes: requireWhole(d.before),
    bufferAfterMinutes: requireWhole(d.after),
  }),
};

// ── Terms ────────────────────────────────────────────────────────────────────────────────────────

export interface TermsDraft {
  cancellationPolicy: string;
  conditions: string[];
}
export const vendorTerms = {
  toDraft: (l: VendorListing): TermsDraft => ({ cancellationPolicy: l.cancellationPolicy, conditions: l.policies }),
  toBody: (d: TermsDraft): UpdateVendorListing => ({ cancellationPolicy: d.cancellationPolicy, policies: d.conditions }),
};
export const venueTerms = {
  toDraft: (l: VenueListing): TermsDraft => ({ cancellationPolicy: l.cancellationPolicy, conditions: l.bookingConditions }),
  toBody: (d: TermsDraft): UpdateVenueListing => ({ cancellationPolicy: d.cancellationPolicy, bookingConditions: d.conditions }),
};

// ── One option: a vehicle, a menu, a room… ───────────────────────────────────────────────────────

export interface SpecDraft {
  key: string;
  label: string;
  value: string;
  placeholder: string;
  /** Added by the vendor, so its name can be changed too. */
  own: boolean;
}
export interface PackageDraft {
  key: string;
  id?: string;
  name: string;
  description: string;
  price: string;
  unit: PriceUnit;
  capacity: string;
  min: string;
  max: string;
  includes: string[];
}
export interface ExtraDraft {
  key: string;
  id?: string;
  name: string;
  description: string;
  price: string;
  unit: ExtraUnit;
  max: string;
}
export interface OptionDraft {
  name: string;
  subtitle: string;
  description: string;
  capacity: string;
  features: string[];
  specs: SpecDraft[];
  photos: PhotoInput[];
  active: boolean;
  packages: PackageDraft[];
  extras: ExtraDraft[];
}

export const newPackage = (category: VendorCategory, name = ''): PackageDraft => ({ key: rowKey(), name, description: '', price: '', unit: LISTING_FORMS[category].units[0]!, capacity: '', min: '1', max: '', includes: [] });
export const newExtra = (category: VendorCategory, name = ''): ExtraDraft => ({ key: rowKey(), name, description: '', price: '', unit: LISTING_FORMS[category].extraUnits[0]!, max: '' });
export const newSpec = (): SpecDraft => ({ key: rowKey(), label: '', value: '', placeholder: '', own: true });

/** The usual details of this category, empty or filled in, then the ones the vendor added. */
function specRows(category: VendorCategory, saved: ListingOption['specs']): SpecDraft[] {
  const usual = LISTING_FORMS[category].specs;
  const own = saved.filter((s) => !usual.some((u) => u.label === s.label));
  return [
    ...usual.map((u) => ({ key: `spec-${u.label}`, label: u.label, value: saved.find((s) => s.label === u.label)?.value ?? '', placeholder: u.placeholder, own: false })),
    ...own.map((s) => ({ key: `spec-${s.label}`, label: s.label, value: s.value, placeholder: '', own: true })),
  ];
}

export function optionToDraft(category: VendorCategory, option: ListingOption | null): OptionDraft {
  if (!option) {
    return { name: '', subtitle: '', description: '', capacity: '', features: [], specs: specRows(category, []), photos: [], active: true, packages: [{ ...newPackage(category), key: 'package-1' }], extras: [] };
  }
  return {
    name: option.name,
    subtitle: option.subtitle,
    description: option.description,
    capacity: text(option.capacity),
    features: option.features,
    specs: specRows(category, option.specs),
    photos: option.images.map(({ url, alt }) => ({ url, alt })),
    active: option.active,
    packages: option.packages.map((p) => ({ key: p.id, id: p.id, name: p.name, description: p.description, price: amountToInput(p.priceMinor), unit: p.unit, capacity: text(p.capacity), min: String(p.minQuantity), max: text(p.maxQuantity), includes: p.includes })),
    extras: option.extras.map((e) => ({ key: e.id, id: e.id, name: e.name, description: e.description, price: amountToInput(e.priceMinor), unit: e.unit, max: text(e.maxQuantity) })),
  };
}

export function draftToOption(category: VendorCategory, d: OptionDraft): ListingOptionInput {
  const asksCapacity = LISTING_FORMS[category].option.capacity !== null;
  return {
    name: d.name,
    subtitle: d.subtitle,
    description: d.description,
    capacity: asksCapacity ? parseWhole(d.capacity) : null,
    features: d.features,
    specs: filledSpecs(d).map((s) => ({ label: s.label, value: s.value })),
    photos: d.photos,
    active: d.active,
    packages: d.packages.map((p) => ({
      ...(p.id ? { id: p.id } : {}),
      name: p.name,
      description: p.description,
      priceMinor: requireAmount(p.price),
      unit: p.unit,
      capacity: parseWhole(p.capacity),
      // A price for the whole event has nothing to count.
      ...(p.unit === 'PER_EVENT' ? { minQuantity: 1, maxQuantity: null } : { minQuantity: parseWhole(p.min) ?? 1, maxQuantity: parseWhole(p.max) }),
      includes: p.includes,
    })),
    extras: d.extras.map((e) => ({
      ...(e.id ? { id: e.id } : {}),
      name: e.name,
      description: e.description,
      priceMinor: requireAmount(e.price),
      unit: e.unit,
      maxQuantity: e.unit === 'PER_EVENT' ? null : parseWhole(e.max),
    })),
  };
}

/** Rows left empty are simply not saved. */
export const filledSpecs = (d: OptionDraft): SpecDraft[] => d.specs.filter((s) => s.value.trim() !== '' || (s.own && s.label.trim() !== ''));

/** A saved option exactly as it is, for switching it on or off, or (without ids) for a copy. */
export function optionInput(option: ListingOption, change: Partial<ListingOptionInput> = {}): ListingOptionInput {
  const { name, subtitle, description, capacity, features, specs, active, packages, extras } = option;
  return { name, subtitle, description, capacity, features, specs, active, photos: option.images.map(({ url, alt }) => ({ url, alt })), packages, extras, ...change };
}
export function optionCopy(option: ListingOption, taken: readonly string[]): ListingOptionInput {
  let name = `${option.name} (copy)`;
  for (let n = 2; taken.includes(name); n += 1) name = `${option.name} (copy ${n})`;
  return optionInput(option, {
    name,
    packages: option.packages.map(({ id: _id, ...p }) => p),
    extras: option.extras.map(({ id: _id, ...e }) => e),
  });
}
