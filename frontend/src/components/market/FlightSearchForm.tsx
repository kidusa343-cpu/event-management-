import type { ReactNode } from 'react';
import { AIRLINE, MAX_FLIGHT_PASSENGERS } from '@event-platform/shared';
import { airportGroups, placeOf, type FlightField, type FlightFormValues, type FlightProblems } from '@/lib/flights';

function Airports() {
  return airportGroups.map((g) => (
    <optgroup key={g.country} label={g.country}>
      {g.airports.map((a) => <option key={a.code} value={a.code}>{placeOf(a.code)}</option>)}
    </optgroup>
  ));
}

/** Plain GET form, like the other searches: works without JavaScript and the address holds the search. */
export function FlightSearchForm({ action, values, problems, dates }: { action: string; values: FlightFormValues; problems: FlightProblems; dates: { today: string; last: string } }) {
  const field = (name: FlightField, label: ReactNode, control: (props: { id: string; name: string; defaultValue: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode) => {
    const id = `f-${name}`;
    const problem = problems[name];
    return (
      <div className="field">
        <label htmlFor={id}>{label}</label>
        {control({ id, name, defaultValue: values[name], ...(problem ? { 'aria-describedby': `${id}-problem`, 'aria-invalid': true as const } : {}) })}
        {problem && <p id={`${id}-problem`} className="field-error">{problem}</p>}
      </div>
    );
  };
  return (
    <form action={action} method="get" role="search" aria-label="Search flights" className="destination flight-search" key={Object.values(values).join('|')}>
      <div className="destination__lead">
        <p className="eyebrow">Flights</p>
        <p className="destination__place">{AIRLINE}</p>
      </div>
      {field('from', 'From', (p) => <select {...p} required><option value="">Choose</option><Airports /></select>)}
      {field('to', 'To', (p) => <select {...p} required><option value="">Choose</option><Airports /></select>)}
      {field('departOn', 'Departure', (p) => <input {...p} type="date" min={dates.today} max={dates.last} required />)}
      {field('returnOn', <>Return <span className="flight-search__optional">(optional)</span></>, (p) => <input {...p} type="date" min={dates.today} max={dates.last} />)}
      {field('passengers', 'Passengers', (p) => (
        <select {...p}>{Array.from({ length: MAX_FLIGHT_PASSENGERS }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>
      ))}
      <div className="destination__actions">
        <button type="submit" className="button button--primary">Search flights</button>
      </div>
    </form>
  );
}
