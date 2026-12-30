'use client';

import { useState } from 'react';
import type { Destination } from '@event-platform/shared';
import { MarketLink as Link } from '@/components/market/MarketLink';
import { destinationLabel, type DestinationValue } from '@/lib/destination';

const listed = (names: readonly string[], chosen: string) => (chosen && !names.includes(chosen) ? [...names, chosen] : names);

/**
 * Where to look: an optional country and, once there is one, an optional city. The same strip on every
 * marketplace page. A plain GET form, so it works without JavaScript and every result is a shareable URL;
 * `keep` carries the page's other filters along.
 */
export function DestinationFilter({ destinations, value, action, keep = [] }: {
  destinations: readonly Destination[];
  value: DestinationValue;
  action: string;
  keep?: readonly (readonly [name: string, value: string])[];
}) {
  const [country, setCountry] = useState(value.country ?? '');
  const [city, setCity] = useState(value.city ?? '');
  const label = destinationLabel(value);
  const cities = destinations.find((d) => d.country === country)?.cities ?? [];
  const everywhere = new URLSearchParams(keep.map(([k, v]) => [k, v])).toString();

  return (
    <form action={action} method="get" role="search" aria-label="Choose a destination" className="destination">
      {keep.map(([name, v]) => <input key={`${name}-${v}`} type="hidden" name={name} value={v} />)}
      <div className="destination__lead">
        <p className="eyebrow">Destination</p>
        <p className="destination__place">{label ?? 'Anywhere in the world'}</p>
      </div>
      <div className="field">
        <label htmlFor="d-country">Country</label>
        <select id="d-country" name="country" value={country} onChange={(e) => { setCountry(e.target.value); setCity(''); }}>
          <option value="">Anywhere</option>
          {listed(destinations.map((d) => d.country), country).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="d-city">City</label>
        <select id="d-city" name="city" value={city} disabled={!country && !city} onChange={(e) => setCity(e.target.value)}>
          <option value="">All cities</option>
          {listed(cities, city).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <div className="destination__actions">
        <button type="submit" className="button button--primary">Show</button>
        {label && <Link href={everywhere ? `${action}?${everywhere}` : action} className="button button--ghost">Show everywhere</Link>}
      </div>
    </form>
  );
}
