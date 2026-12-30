'use client';

import {
  EVENT_TYPES,
  LISTING_COUNTRIES,
  LISTING_CURRENCIES,
  LISTING_FORMS,
  VENDOR_CATEGORY_INFO,
  VENUE_CATEGORIES,
  VENUE_SUGGESTIONS,
  type Listing,
  type VendorListing,
  type VenueListing,
} from '@event-platform/shared';
import type { FieldErrors } from '@/lib/form';
import { EVENT_TYPE_LABELS } from '@/lib/format';
import { citiesOf, newSpace, vendorDetails, venueDetails, withCountry, type PlaceDraft, type SpaceDraft, type VendorDetailsDraft, type VenueDetailsDraft } from '@/lib/listing-draft';
import { Icon } from './Icon';
import { Panel, SectionForm, useSectionForm, type EditorHandle } from './editor-form';
import { ChipsField, PillGroup, SelectField, Switch, TextArea, TextField } from './fields';

export const VENUE_TYPES: Readonly<Record<VenueListing['venueCategory'], string>> = {
  BALLROOM: 'Ballroom',
  ROOFTOP: 'Rooftop',
  TERRACE: 'Terrace',
  GARDEN: 'Garden',
  VILLA: 'Villa',
  HOTEL: 'Hotel',
  RESTAURANT: 'Restaurant',
  LOFT: 'Loft',
  WATERFRONT: 'Waterfront',
};
const SETTINGS = [
  { value: 'INDOOR', label: 'Indoors' },
  { value: 'OUTDOOR', label: 'Outdoors' },
  { value: 'INDOOR_OUTDOOR', label: 'Indoors and outdoors' },
] as const;

const countries = (current: string) => [...new Set([...LISTING_COUNTRIES.map((c) => c.name as string), ...(current ? [current] : [])])].map((name) => ({ value: name, label: name }));
const zones = (current: string) => [...new Set([current, ...LISTING_COUNTRIES.map((c) => c.timezone as string)])].map((tz) => ({ value: tz, label: tz.replace(/^.*\//, '').replace(/_/g, ' ') }));
const currencies = (current: string) => [...new Set([current, ...LISTING_CURRENCIES])].map((c) => ({ value: c, label: c }));

/** Name, one-line introduction and description: the same three questions for everyone. */
function Words<D extends { name: string; tagline: string; description: string }>({ d, set, errors, example }: { d: D; set: <K extends 'name' | 'tagline' | 'description'>(key: K, value: D[K]) => void; errors: FieldErrors; example: string }) {
  return (
    <>
      <TextField label="Listing name" value={d.name} maxLength={160} error={errors['name']} onChange={(v) => set('name', v as D['name'])} />
      <TextField label="In one line" hint="Shown under the name on your card." placeholder={example} value={d.tagline} maxLength={240} error={errors['tagline']} onChange={(v) => set('tagline', v as D['tagline'])} />
      <TextArea label="Description" hint="What makes it special, and what customers can expect. At least 40 characters." value={d.description} maxLength={5000} rows={6} error={errors['description']} onChange={(v) => set('description', v as D['description'])} />
    </>
  );
}

/** Country, city and area; the time zone follows the country, and both can still be changed. */
function Place<D extends PlaceDraft>({ d, change, errors, priced }: { d: D; change: (next: D) => void; errors: FieldErrors; priced: boolean }) {
  return (
    <>
      <div className="vd-fields vd-fields--3">
        <SelectField label="Country" value={d.country} options={countries(d.country)} error={errors['country']} onChange={(c) => change(withCountry(d, c, priced))} />
        <TextField label="City" suggestions={citiesOf(d.country)} value={d.city} maxLength={100} error={errors['city']} onChange={(city) => change({ ...d, city })} />
        <TextField label="Area or region" placeholder="Optional" value={d.region} maxLength={100} error={errors['region']} onChange={(region) => change({ ...d, region })} />
      </div>
      <details className="vd-more" open={errors['currency'] || errors['timezone'] ? true : undefined}>
        <summary>Currency {d.currency}, {d.timezone.replace(/^.*\//, '').replace(/_/g, ' ')} time</summary>
        <div className="vd-fields vd-fields--2">
          <SelectField label="Currency of your prices" value={d.currency} options={currencies(d.currency)} disabled={priced} error={errors['currency']}
            hint={priced ? 'Your prices are already in this currency.' : undefined} onChange={(currency) => change({ ...d, currency })} />
          <SelectField label="Time zone" value={d.timezone} options={zones(d.timezone)} error={errors['timezone']} onChange={(timezone) => change({ ...d, timezone })} />
        </div>
      </details>
    </>
  );
}

const vendorPreview = (d: VendorDetailsDraft): Partial<Listing> => ({ name: d.name, tagline: d.tagline, city: d.city, country: d.country, currency: d.currency, serviceAreas: d.serviceAreas, tags: d.tags });
const venuePreview = (d: VenueDetailsDraft): Partial<Listing> => ({ name: d.name, tagline: d.tagline, city: d.city, country: d.country, currency: d.currency, venueCategory: d.venueCategory, maxCapacity: Number(d.maxCapacity) || 1 });

export function VendorDetails({ listing, editor }: { listing: VendorListing; editor: EditorHandle }) {
  const state = useSectionForm({ listing, section: 'details', editor, ...vendorDetails, toPreview: vendorPreview });
  const { draft: d, set, setDraft, errors } = state;
  const form = LISTING_FORMS[listing.category];
  const { facets } = VENDOR_CATEGORY_INFO[listing.category];
  return (
    <SectionForm label="Details" editor={editor} state={state}>
      <Panel title="The introduction">
        <Words d={d} set={set} errors={errors} example="What you do, in a sentence" />
      </Panel>
      <Panel title="Where you work">
        <Place d={d} change={setDraft} errors={errors} priced={listing.options.length > 0} />
        {form.travels && (
          <ChipsField label="Places you serve" hint="Customers searching in these places will find you." placeholder="Add a city or area" value={d.serviceAreas} max={20} maxLength={100}
            suggestions={d.city.trim() ? [d.city.trim()] : []} error={errors['serviceAreas']} onChange={(v) => set('serviceAreas', v)} />
        )}
      </Panel>
      <Panel title="Help customers find you" hint="Customers narrow their search with these.">
        {facets.map((f) => {
          const own = f.options.map((o) => ({ value: `${f.key}:${o.value}`, label: o.label }));
          return (
            <PillGroup key={f.key} label={f.label} options={own} value={d.tags.filter((t) => t.startsWith(`${f.key}:`))}
              onChange={(chosen) => set('tags', [...d.tags.filter((t) => !t.startsWith(`${f.key}:`)), ...chosen])} />
          );
        })}
        {errors['tags'] && <p className="field-error">{errors['tags']}</p>}
        <ChipsField label="Good to know" hint="Short reasons to choose you." placeholder="Add your own" value={d.features} max={20} suggestions={form.features} error={errors['features']} onChange={(v) => set('features', v)} />
      </Panel>
    </SectionForm>
  );
}

function SpaceCard({ s, index, errors, change, remove }: { s: SpaceDraft; index: number; errors: FieldErrors; change: (next: SpaceDraft) => void; remove: () => void }) {
  const at = (field: string) => errors[`spaces.${index}.${field}`];
  const name = s.name.trim() || `Space ${index + 1}`;
  return (
    <li className="vd-row" aria-label={name}>
      <div className="vd-fields vd-fields--3">
        <TextField label="Name of the space" placeholder="Grand hall" value={s.name} maxLength={120} error={at('name')} onChange={(v) => change({ ...s, name: v })} />
        <SelectField label="Setting" value={s.setting} options={SETTINGS.slice(0, 2) as unknown as { value: 'INDOOR' | 'OUTDOOR'; label: string }[]} onChange={(setting) => change({ ...s, setting })} />
        <TextField label="Floor area" suffix="m²" inputMode="decimal" value={s.areaSqm} error={at('areaSqm')} onChange={(v) => change({ ...s, areaSqm: v })} />
      </div>
      <div className="vd-fields vd-fields--3">
        <TextField label="Seated for dinner" placeholder="Guests" inputMode="numeric" value={s.capacityBanquet} error={at('capacityBanquet')} onChange={(v) => change({ ...s, capacityBanquet: v })} />
        <TextField label="Standing" placeholder="Guests" inputMode="numeric" value={s.capacityStanding} error={at('capacityStanding')} onChange={(v) => change({ ...s, capacityStanding: v })} />
        <TextField label="In theatre rows" placeholder="Guests" inputMode="numeric" value={s.capacityTheatre} error={at('capacityTheatre')} onChange={(v) => change({ ...s, capacityTheatre: v })} />
      </div>
      <button type="button" className="vd-remove" aria-label={`Remove ${name}`} onClick={remove}><Icon name="trash" />Remove</button>
    </li>
  );
}

export function VenueDetails({ listing, editor }: { listing: VenueListing; editor: EditorHandle }) {
  const state = useSectionForm({ listing, section: 'details', editor, ...venueDetails, toPreview: venuePreview });
  const { draft: d, set, setDraft, errors } = state;
  return (
    <SectionForm label="Details" editor={editor} state={state}>
      <Panel title="The introduction" hint="The first things customers read about your venue.">
        <Words d={d} set={set} errors={errors} example="A candle-lit ballroom above the old town" />
        <div className="vd-fields vd-fields--3">
          <SelectField label="Kind of venue" value={d.venueCategory} options={VENUE_CATEGORIES.map((c) => ({ value: c, label: VENUE_TYPES[c] }))} onChange={(v) => set('venueCategory', v)} />
          <SelectField label="Setting" value={d.setting} options={SETTINGS} onChange={(v) => set('setting', v)} />
          <TextField label="Most guests it holds" inputMode="numeric" placeholder="250" value={d.maxCapacity} error={errors['maxCapacity']} onChange={(v) => set('maxCapacity', v)} />
        </div>
      </Panel>
      <Panel title="Where it is">
        <TextField label="Address" placeholder="Street, building" value={d.address} maxLength={240} error={errors['address']} onChange={(v) => set('address', v)} />
        <Place d={d} change={setDraft} errors={errors} priced={listing.hourlyRateMinor > 0} />
      </Panel>
      <Panel title="What it suits" hint="Customers choose venues by the event they are planning.">
        <PillGroup label="Events" options={EVENT_TYPES.map((t) => ({ value: t, label: EVENT_TYPE_LABELS[t] }))} value={d.eventTypes} error={errors['eventTypes']} onChange={(v) => set('eventTypes', v)} />
      </Panel>
      <Panel title="Spaces" hint="The rooms and gardens guests will use. Optional, and worth it for larger venues."
        action={d.spaces.length < 12 && <button type="button" className="button button--ghost button--small" onClick={() => set('spaces', [...d.spaces, newSpace()])}><Icon name="plus" />Add a space</button>}>
        {errors['spaces'] && <p className="field-error">{errors['spaces']}</p>}
        {d.spaces.length > 0 && (
          <ul className="vd-rows">
            {d.spaces.map((s, i) => (
              <SpaceCard key={s.key} s={s} index={i} errors={errors} change={(next) => set('spaces', d.spaces.map((x) => (x.key === s.key ? next : x)))} remove={() => set('spaces', d.spaces.filter((x) => x.key !== s.key))} />
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="On site">
        <ChipsField label="Facilities" placeholder="Add your own" value={d.facilities} max={30} suggestions={VENUE_SUGGESTIONS.facilities} error={errors['facilities']} onChange={(v) => set('facilities', v)} />
        <ChipsField label="Accessibility" placeholder="Add your own" value={d.accessibility} max={15} suggestions={VENUE_SUGGESTIONS.accessibility} error={errors['accessibility']} onChange={(v) => set('accessibility', v)} />
        <Switch label="Parking on site" checked={d.parkingAvailable} onChange={(v) => set('parkingAvailable', v)} />
        {d.parkingAvailable && (
          <div className="vd-fields vd-fields--2">
            <TextField label="Parking places" inputMode="numeric" placeholder="80" value={d.parkingSpaces} error={errors['parkingSpaces']} onChange={(v) => set('parkingSpaces', v)} />
            <TextField label="Good to know about parking" placeholder="Free for guests, valet on request" value={d.parkingDetails} maxLength={500} error={errors['parkingDetails']} onChange={(v) => set('parkingDetails', v)} />
          </div>
        )}
      </Panel>
    </SectionForm>
  );
}
