import { MarketLink as Link } from '@/components/market/MarketLink';
import { VENDOR_CATEGORY_INFO, type VendorCategory } from '@event-platform/shared';
import { marketLinks } from '@/lib/market-links';

export interface VendorFilterValues {
  location?: string | undefined;
  date?: string | undefined;
  guests?: string | undefined;
  tags?: readonly string[] | undefined;
  sort?: string | undefined;
  /** The chosen destination stays when the other filters change. */
  country?: string | undefined;
  city?: string | undefined;
}

/**
 * Category filters as a plain GET form: works without JavaScript, and every result is a shareable URL.
 * Each ticked option is sent as `tag=key:value`; the page joins them into the API's `tags` filter.
 */
export function VendorFilters({ category, values, base = '' }: { category: VendorCategory; values: VendorFilterValues; base?: string }) {
  const info = VENDOR_CATEGORY_INFO[category];
  const href = marketLinks(base).category(category);
  const checked = new Set(values.tags ?? []);
  return (
    <form role="search" aria-label={`Filter ${info.label}`} method="get" action={href} className="vendor-filters">
      {values.country && <input type="hidden" name="country" value={values.country} />}
      {values.city && <input type="hidden" name="city" value={values.city} />}
      <div className="vendor-filters__fields">
        <div className="field">
          <label htmlFor="vf-location">Location</label>
          <input id="vf-location" name="location" type="search" maxLength={100} placeholder="City or area served" defaultValue={values.location} autoComplete="address-level2" />
        </div>
        <div className="field">
          <label htmlFor="vf-date">Date</label>
          <input id="vf-date" name="date" type="date" defaultValue={values.date} />
        </div>
        {info.capacityLabel && (
          <div className="field">
            <label htmlFor="vf-guests">{info.capacityLabel}</label>
            <input id="vf-guests" name="guests" type="number" min={1} max={10000} inputMode="numeric" defaultValue={values.guests} />
          </div>
        )}
        <div className="field">
          <label htmlFor="vf-sort">Sort by</label>
          <select id="vf-sort" name="sort" defaultValue={values.sort ?? 'recommended'}>
            <option value="recommended">Recommended</option>
            <option value="rating">Highest rated</option>
            <option value="price">Lowest starting price</option>
          </select>
        </div>
      </div>
      <div className="vendor-filters__facets">
        {info.facets.map((facet) => (
          <fieldset key={facet.key} className="facet">
            <legend className="facet__legend">{facet.label}</legend>
            <div className="facet__options">
              {facet.options.map((o) => {
                const tag = `${facet.key}:${o.value}`;
                return (
                  <label key={tag} className="facet-chip">
                    <input type="checkbox" name="tag" value={tag} defaultChecked={checked.has(tag)} className="facet-chip__input" />
                    <span className="facet-chip__label">{o.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="vendor-filters__actions">
        <button type="submit" className="button button--primary">Show vendors</button>
        <Link href={href} className="button button--ghost">Clear filters</Link>
      </div>
    </form>
  );
}
