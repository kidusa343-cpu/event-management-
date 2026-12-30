import { EVENT_TYPES } from '@event-platform/shared';
import { EVENT_TYPE_LABELS } from '@/lib/format';

export interface SearchValues {
  location?: string | undefined;
  date?: string | undefined;
  eventType?: string | undefined;
  guests?: string | undefined;
  /** The chosen destination stays when something else is searched for. */
  country?: string | undefined;
  city?: string | undefined;
}

/** Plain GET form: works without JavaScript and keeps searches shareable as URLs. */
export function VenueSearchForm({ values = {}, action = '/venues' }: { values?: SearchValues; action?: string }) {
  return (
    <form action={action} method="get" role="search" aria-label="Search venues" className="search-form">
      {values.country && <input type="hidden" name="country" value={values.country} />}
      {values.city && <input type="hidden" name="city" value={values.city} />}
      <div className="field">
        <label htmlFor="s-location">Location</label>
        <input id="s-location" name="location" type="search" placeholder="City or country" defaultValue={values.location ?? ''} maxLength={100} />
      </div>
      <div className="field">
        <label htmlFor="s-date">Date</label>
        <input id="s-date" name="date" type="date" defaultValue={values.date ?? ''} />
      </div>
      <div className="field">
        <label htmlFor="s-type">Event type</label>
        <select id="s-type" name="eventType" defaultValue={values.eventType ?? ''}>
          <option value="">Any event</option>
          {EVENT_TYPES.map((t) => <option key={t} value={t}>{EVENT_TYPE_LABELS[t]}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="s-guests">Guests</label>
        <input id="s-guests" name="guests" type="number" inputMode="numeric" min={1} max={10000} placeholder="e.g. 120" defaultValue={values.guests ?? ''} />
      </div>
      <button type="submit" className="button button--primary">Search</button>
    </form>
  );
}
