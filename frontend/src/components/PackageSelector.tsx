'use client';

import { Suspense, useCallback, useId, useState } from 'react';
import {
  BOOKING_MODES,
  MAX_SECONDARY_QUANTITY,
  UNBOOKABLE_UNITS,
  PRICE_UNIT_DIMENSIONS,
  estimateVendorSelection,
  type Dimension,
  type VendorEstimate,
  type VendorExtra,
  type VendorPackage,
  type VendorCategory,
  type VendorService,
} from '@event-platform/shared';
import { DIMENSION_LABELS, formatPrice, formatPriceWithUnit } from '@/lib/vendor-format';
import { PRICING_MODEL_COPY } from '@/lib/vendors';
import { Picture } from './Picture';
import { VendorBookingPanel } from './booking/VendorBookingPanel';
import { AddToWorkspace } from './workspace/AddToWorkspace';

/** The option this selector prices, for adding it to an event and booking it. */
export interface OptionRef {
  vendorSlug: string;
  optionSlug: string;
  optionName: string;
  photo: { url: string; alt: string } | null;
}

const EXTRA_DIMENSION: Record<VendorExtra['unit'], Dimension | null> = { PER_EVENT: null, PER_PERSON: 'guests', PER_HOUR: 'hours', PER_ITEM: 'items' };

interface Bounds {
  min: number;
  max: number | null;
}

/** Bounds of each quantity a package is priced by: the first by the package, the rest (days, nights) 1–30. */
function packageBounds(pkg: VendorPackage): { dim: Dimension; bounds: Bounds }[] {
  return PRICE_UNIT_DIMENSIONS[pkg.unit].map((dim, i) => ({
    dim,
    bounds: i === 0 ? { min: Math.max(1, pkg.minQuantity), max: pkg.maxQuantity } : { min: 1, max: MAX_SECONDARY_QUANTITY },
  }));
}

const defaultQuantities = (pkg: VendorPackage) => Object.fromEntries(packageBounds(pkg).map(({ dim, bounds }) => [dim, String(bounds.min)]));

/**
 * An extra starts at the quantity already chosen for the same thing (a cover per chair hired), or
 * a per-person extra at the package's head count; always within the extra's limit.
 */
function defaultExtraQuantity(extra: VendorExtra, pkg: VendorPackage, quantities: Record<string, string>): number {
  const dim = EXTRA_DIMENSION[extra.unit];
  const chosen = dim ? Number(quantities[dim]) : NaN;
  const guess = Number.isSafeInteger(chosen) && chosen > 0 ? chosen : dim === 'guests' && pkg.capacity ? pkg.capacity : 1;
  return extra.maxQuantity ? Math.min(guess, extra.maxQuantity) : guess;
}

/** Why a typed quantity is not accepted, or null when it is. */
function quantityProblem(raw: string, { min, max }: Bounds, noun: string): string | null {
  const n = Number(raw);
  if (raw.trim() === '' || !Number.isSafeInteger(n)) return `Enter a whole number of ${noun}.`;
  if (n < min) return `Choose at least ${min} ${noun}.`;
  if (max !== null && n > max) return `Choose at most ${max} ${noun}.`;
  return null;
}

function Stepper({ id, label, noun, value, bounds, onChange }: {
  id: string;
  label: string;
  noun: string;
  value: string;
  bounds: Bounds;
  onChange: (value: string) => void;
}) {
  const n = Number(value);
  const valid = value.trim() !== '' && Number.isSafeInteger(n);
  return (
    <div className="stepper">
      <label htmlFor={id} className="stepper__label">{label}</label>
      <div className="stepper__control">
        <button type="button" className="stepper__button" aria-label={`Fewer ${noun}`} disabled={valid && n <= bounds.min}
          onClick={() => onChange(String(valid ? Math.max(bounds.min, n - 1) : bounds.min))}>−</button>
        <input id={id} type="number" inputMode="numeric" className="stepper__input" min={bounds.min} max={bounds.max ?? undefined}
          value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="stepper__button" aria-label={`More ${noun}`} disabled={valid && bounds.max !== null && n >= bounds.max}
          onClick={() => onChange(String(valid ? (bounds.max === null ? n + 1 : Math.min(bounds.max, n + 1)) : bounds.min))}>+</button>
      </div>
    </div>
  );
}

/**
 * Packages and pricing of a vendor's services. Customers pick a service, a package (guest tier,
 * vehicle, Basic/Standard/Premium, item, room…), the quantities it is priced by and any extras, and
 * see what is included, what costs extra and an itemised estimate. The estimate uses the same shared
 * pricing function as the API, and quantities outside the vendor's limits are refused, not clamped.
 */
export function PackageSelector({ services: listed, currency, category, capacityLabel, showIntro = true, addToEvent }: {
  services: VendorService[];
  currency: string;
  category: VendorCategory;
  /** "Guests" or "Passengers" for this category, or null. */
  capacityLabel: string | null;
  /** Show the service's photo, description and details above its packages (off when the page already does). */
  showIntro?: boolean;
  /** On an option's page: offer "Add to my event" and "Book now" with the configuration shown in the estimate. */
  addToEvent?: OptionRef;
}) {
  const uid = useId();
  // Prices this category is never booked by (vehicles by the hour) are not offered at all.
  const refused = UNBOOKABLE_UNITS[category] ?? [];
  const services = listed.map((s) => ({ ...s, packages: s.packages.filter((p) => !refused.includes(p.unit)), extras: s.extras.filter((e) => !refused.includes(e.unit)) }));
  const wholeDays = BOOKING_MODES[category].kind === 'DAYS';
  const [bookedDays, setBookedDays] = useState(1);
  const onDays = useCallback((n: number) => setBookedDays(n), []);
  const [serviceIndex, setServiceIndex] = useState(0);
  const service = services[serviceIndex];
  const [packageId, setPackageId] = useState(service?.packages[0]?.id);
  const pkg = service?.packages.find((p) => p.id === packageId) ?? service?.packages[0];
  const [quantities, setQuantities] = useState<Record<string, string>>(() => (pkg ? defaultQuantities(pkg) : {}));
  const [added, setExtras] = useState<Record<string, string>>({});
  // The vendor may have changed the listing since it was opened: what is no longer offered is not chosen either.
  const extras = Object.fromEntries(Object.entries(added).filter(([id]) => service?.extras.some((e) => e.id === id)));
  if (pkg && pkg.id !== packageId) choosePackage(pkg);

  if (!service || !pkg) {
    return <p className="empty">This vendor has not published packages yet.</p>;
  }

  function choosePackage(next: VendorPackage) {
    setPackageId(next.id);
    setQuantities(defaultQuantities(next));
  }
  function chooseService(index: number) {
    const next = services[index]!;
    setServiceIndex(index);
    setExtras({});
    if (next.packages[0]) choosePackage(next.packages[0]);
  }
  function toggleExtra(extra: VendorExtra, on: boolean) {
    setExtras((current) => {
      const copy = { ...current };
      if (on) copy[extra.id] = String(defaultExtraQuantity(extra, pkg!, quantities));
      else delete copy[extra.id];
      return copy;
    });
  }

  const dims = packageBounds(pkg);
  // Whole-day hires: days (or nights) follow the dates chosen for the booking, not a separate number.
  const fromDates = (dim: Dimension) => wholeDays && (dim === 'days' || dim === 'nights');
  const quantityOf = (dim: Dimension) => (fromDates(dim) ? String(bookedDays) : (quantities[dim] ?? defaultQuantities(pkg)[dim] ?? ''));
  const problems = [
    ...dims.map(({ dim, bounds }) => quantityProblem(quantityOf(dim), bounds, dim)),
    ...service.extras.map((e) => {
      const dim = EXTRA_DIMENSION[e.unit];
      return dim && e.id in extras ? quantityProblem(extras[e.id]!, { min: 1, max: e.maxQuantity }, `${dim} for ${e.name}`) : null;
    }),
  ].filter((p): p is string => p !== null);

  let estimate: VendorEstimate | null = null;
  if (problems.length === 0) {
    estimate = estimateVendorSelection(currency, pkg, service.extras, {
      quantities: Object.fromEntries(dims.map(({ dim }) => [dim, Number(quantityOf(dim))])),
      extras: Object.entries(extras).map(([id, quantity]) => ({ id, quantity: Number(quantity) || 1 })),
    });
  }
  const selection = estimate
    ? {
        packageId: pkg.id,
        quantities: Object.fromEntries(dims.map(({ dim }) => [dim, Number(quantityOf(dim))])),
        extras: Object.entries(extras).map(([id, quantity]) => ({ id, quantity: Number(quantity) || 1 })),
      }
    : null;
  const copy = PRICING_MODEL_COPY[service.pricingModel];

  return (
    <div className="packages">
      {services.length > 1 && (
        <div className="packages__services" role="group" aria-label="Services">
          {services.map((s, i) => (
            <button key={s.id} type="button" className="chip" aria-pressed={i === serviceIndex} onClick={() => chooseService(i)}>{s.name}</button>
          ))}
        </div>
      )}

      {showIntro && (
        <div className="packages__service">
          {service.image && (
            <div className="packages__media">
              <Picture src={service.image.url} alt={service.image.alt} sizes="(max-width: 960px) 92vw, 420px" className="packages__image" />
            </div>
          )}
          <div className="packages__intro">
            <h3 className="packages__title">{service.name}</h3>
            <p className="prose">{service.description}</p>
            {service.specs.length > 0 && (
              <dl className="specs">
                {service.specs.map((s) => (
                  <div key={s.label} className="specs__row"><dt>{s.label}</dt><dd>{s.value}</dd></div>
                ))}
              </dl>
            )}
          </div>
        </div>
      )}

      <div className="packages__layout">
        <div className="packages__choices">
          <fieldset className="package-options">
            <legend className="packages__legend">{copy.choose}</legend>
            <p className="field-hint">{copy.hint}</p>
            <div className="package-options__list">
              {service.packages.map((p) => (
                <label key={p.id} className="package-option">
                  <input type="radio" name={`${uid}-package`} value={p.id} checked={p.id === pkg.id} onChange={() => choosePackage(p)} className="package-option__input" />
                  <span className="package-option__body">
                    <span className="package-option__name">{p.name}</span>
                    <span className="package-option__price">{formatPriceWithUnit(p.priceMinor, p.unit, currency)}</span>
                    {p.capacity !== null && capacityLabel && <span className="package-option__capacity">Up to {p.capacity} {capacityLabel.toLowerCase()}</span>}
                    {p.description && <span className="package-option__description">{p.description}</span>}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {dims.some(({ dim }) => !fromDates(dim)) && (
            <div className="packages__quantities">
              {dims.filter(({ dim }) => !fromDates(dim)).map(({ dim, bounds }) => (
                <Stepper key={dim} id={`${uid}-${dim}`} label={DIMENSION_LABELS[dim]} noun={dim} bounds={bounds} value={quantityOf(dim)}
                  onChange={(v) => setQuantities((q) => ({ ...q, [dim]: v }))} />
              ))}
            </div>
          )}

          {service.extras.length > 0 && (
            <div className="packages__extras">
              <h4 id={`${uid}-extras`} className="packages__legend">Costs extra</h4>
              <ul className="extras" aria-labelledby={`${uid}-extras`}>
                {service.extras.map((e) => {
                  const dim = EXTRA_DIMENSION[e.unit];
                  const on = e.id in extras;
                  return (
                    <li key={e.id} className="extra" data-selected={on}>
                      <label className="extra__choice">
                        <input type="checkbox" checked={on} onChange={(ev) => toggleExtra(e, ev.target.checked)} className="extra__input" />
                        <span className="extra__name">{e.name}</span>
                        <span className="extra__price">{formatPriceWithUnit(e.priceMinor, e.unit, currency)}</span>
                      </label>
                      {e.description && <p className="extra__description">{e.description}</p>}
                      {on && dim && (
                        <Stepper id={`${uid}-extra-${e.id}`} label={`${e.name}: ${dim}`} noun={dim} value={extras[e.id]!}
                          bounds={{ min: 1, max: e.maxQuantity }} onChange={(v) => setExtras((x) => ({ ...x, [e.id]: v }))} />
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        <aside className="estimate" aria-label="Your estimate">
          <p className="eyebrow">Your estimate</p>
          {pkg.includes.length > 0 && (
            <>
              <h4 className="estimate__heading">What’s included</h4>
              <ul className="estimate__includes" aria-label={`Included in ${pkg.name}`}>
                {pkg.includes.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </>
          )}
          <div aria-live="polite">
            {estimate ? (
              <>
                <ul className="estimate__lines" aria-label="Estimate breakdown">
                  {estimate.lines.map((line, i) => (
                    <li key={`${i}-${line.label}`} className="estimate__line">
                      <span className="estimate__label">{line.label}</span>
                      {line.detail && <span className="estimate__detail">{line.detail}</span>}
                      <span className="estimate__amount">{formatPrice(line.amountMinor, currency)}</span>
                    </li>
                  ))}
                </ul>
                <p className="estimate__total">
                  <span>Estimated total</span>
                  <strong data-testid="estimate-total">{formatPrice(estimate.totalMinor, currency)}</strong>
                </p>
              </>
            ) : (
              <p role="alert" className="field-error">{problems[0]}</p>
            )}
          </div>
          <p className="field-hint">
            {wholeDays && dims.some(({ dim }) => fromDates(dim))
              ? `The vendor’s listed prices, for the ${dims.some(({ dim }) => dim === 'nights') ? 'nights' : 'days'} you choose below.`
              : 'The vendor’s listed prices.'}
          </p>
          {addToEvent && (
            <>
              <AddToWorkspace
                target={{ source: 'VENDOR_OPTION', vendorSlug: addToEvent.vendorSlug, optionSlug: addToEvent.optionSlug, selection }}
                name={addToEvent.optionName}
                category={category}
                photo={addToEvent.photo}
                href={`/vendors/${addToEvent.vendorSlug}/${addToEvent.optionSlug}`}
              />
              <Suspense fallback={null}>
                <VendorBookingPanel
                  vendorSlug={addToEvent.vendorSlug}
                  optionSlug={addToEvent.optionSlug}
                  optionName={addToEvent.optionName}
                  packageName={pkg.name}
                  category={category}
                  currency={currency}
                  selection={selection}
                  totalMinor={estimate?.totalMinor ?? null}
                  onDays={onDays}
                />
              </Suspense>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
