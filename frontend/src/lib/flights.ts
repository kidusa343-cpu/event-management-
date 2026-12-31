import {
  AIRPORTS,
  FLIGHT_COUNTRIES,
  FLIGHT_HORIZON_DAYS,
  addDays,
  airportByCode,
  airportTime,
  flightSearchQuerySchema,
  type FlightJourney,
  type FlightSearch,
  type PlanItem,
  type Workspace,
} from '@event-platform/shared';

/** What the search form shows: always text, as typed or suggested. */
export type FlightFormValues = Record<'from' | 'to' | 'departOn' | 'returnOn' | 'passengers', string>;
export type FlightField = keyof FlightFormValues;
export type FlightProblems = Partial<Record<FlightField, string>>;
const FIELDS: readonly FlightField[] = ['from', 'to', 'departOn', 'returnOn', 'passengers'];
export const isFlightField = (path: string | null): path is FlightField => FIELDS.includes(path as FlightField);

/** A flight, any flight: no airline's colours or logo. CC0, see public/vendors/CREDITS.md. */
export const AIRLINE_PHOTO = { url: '/vendors/ethiopian-airlines/1.jpg', alt: 'The wing of an aircraft above the clouds at sunset' };

/** The search fields of an address, to take along to another page; '' when there are none. */
export function flightQuery(params: Record<string, string | string[] | undefined>): string {
  const query = new URLSearchParams(FIELDS.flatMap((f) => (typeof params[f] === 'string' && params[f] ? [[f, params[f].slice(0, 20)]] : []))).toString();
  return query ? `?${query}` : '';
}

export const airportGroups = FLIGHT_COUNTRIES.map((country) => ({ country, airports: AIRPORTS.filter((a) => a.country === country) }));
export const cityOf = (code: string) => airportByCode(code)?.city ?? code;
export const placeOf = (code: string) => `${cityOf(code)} (${code})`;

export const bookableDates = (now: Date) => {
  const today = now.toISOString().slice(0, 10);
  return { today, last: addDays(today, FLIGHT_HORIZON_DAYS) };
};

/** A first suggestion from the event: there the day before, back the day after, to the city of its venue. */
export function flightDefaults(event: Pick<Workspace, 'startDate' | 'endDate'>, items: readonly PlanItem[], now: Date): FlightFormValues {
  const { today, last } = bookableDates(now);
  const open = (d: string) => (d >= today && d <= last ? d : '');
  const departOn = event.startDate ? open(addDays(event.startDate, -1)) : '';
  const venue = items.find((i) => i.category === 'VENUES' && i.status === 'SELECTED' && i.location);
  const city = venue?.location?.split(',').at(-1)?.trim().toLowerCase();
  const to = AIRPORTS.find((a) => a.code !== 'ADD' && a.city.toLowerCase() === city)?.code ?? '';
  return { from: 'ADD', to, departOn, returnOn: departOn ? open(addDays(event.endDate ?? event.startDate!, 1)) : '', passengers: '1' };
}

export type ReadFlightSearch = { values: FlightFormValues; search: FlightSearch | null; problems: FlightProblems };

/** The search in the address: what to ask for, or what is wrong with it, field by field. Without one, the suggestion. */
export function readFlightSearch(params: Record<string, string | string[] | undefined>, defaults: FlightFormValues): ReadFlightSearch {
  if (!FIELDS.some((f) => params[f] !== undefined)) return { values: defaults, search: null, problems: {} };
  const text = (f: FlightField) => {
    const v = params[f];
    return typeof v === 'string' ? v.trim().slice(0, 20) : '';
  };
  const values = Object.fromEntries(FIELDS.map((f) => [f, text(f)])) as FlightFormValues;
  const filled = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ''));
  const parsed = flightSearchQuerySchema.safeParse(filled);
  if (parsed.success) return { values, search: parsed.data, problems: {} };
  const problems: FlightProblems = {};
  for (const issue of parsed.error.issues) {
    const field = String(issue.path[0] ?? '') as FlightField;
    problems[field] ??= values[field] ? issue.message : { from: 'Choose where to leave from.', to: 'Choose a destination.', departOn: 'Choose a date.', returnOn: '', passengers: 'Choose how many.' }[field];
  }
  return { values, search: null, problems };
}

const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const MINUTE = 60_000;

/** One direction as people read it: each end in its own local time. */
export function describeJourney(j: FlightJourney) {
  const [leaves, lands] = [airportTime(j.departsAt, j.from), airportTime(j.arrivesAt, j.to)];
  const minutes = Math.round((Date.parse(j.arrivesAt) - Date.parse(j.departsAt)) / MINUTE);
  const days = Math.round((Date.parse(lands.date) - Date.parse(leaves.date)) / (24 * 60 * MINUTE));
  const stops = j.segments.slice(0, -1).map((s) => cityOf(s.to));
  return {
    date: DAY.format(new Date(`${leaves.date}T00:00:00Z`)),
    leaves: leaves.time,
    lands: lands.time,
    nextDay: days > 0 ? `+${days} ${days === 1 ? 'day' : 'days'}` : null,
    route: stops.length ? `${stops.length} ${stops.length === 1 ? 'stop' : 'stops'} in ${stops.join(', ')}` : 'Direct',
    duration: [`${Math.floor(minutes / 60)} h`, ...(minutes % 60 ? [`${minutes % 60} min`] : [])].join(' '),
    flights: j.segments.map((s) => s.flightNumber).join(', '),
  };
}
