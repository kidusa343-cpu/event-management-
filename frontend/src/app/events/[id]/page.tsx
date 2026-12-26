import type { Metadata } from 'next';
import { Picture } from '@/components/Picture';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { EVENT_TYPE_LABELS, formatRange } from '@/lib/format';
import { getCurrentUser, getEvent } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Event workspace' };

const MODULE_LABELS = {
  CHECKLIST: 'Checklist',
  VENDORS: 'Vendors',
  GUESTS: 'Guest list',
  SCHEDULE: 'Run of show',
  SEATING: 'Seating',
  BUDGET: 'Budget',
} as const;

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getCurrentUser().catch(() => null))) redirect(`/login?next=${encodeURIComponent(`/events/${id}`)}`);
  const event = await getEvent(id);
  if (!event) notFound();
  return (
    <div className="container section">
      <header className="workspace__header">
        <div className="workspace__media">
          {event.venue.coverImage && <Picture src={event.venue.coverImage.url} alt={event.venue.coverImage.alt} priority sizes="(max-width: 900px) 100vw, 40vw" className="workspace__image" />}
        </div>
        <div>
          <p className="eyebrow">Event workspace · {EVENT_TYPE_LABELS[event.eventType]}</p>
          <h1 className="display display--dark">{event.title}</h1>
          <dl className="facts">
            <div><dt>Venue</dt><dd><Link href={`/venues/${event.venue.slug}`}>{event.venue.name}</Link>, {event.venue.city}</dd></div>
            <div><dt>Date & time</dt><dd>{formatRange(event.startsAt, event.endsAt, event.timezone)} ({event.timezone})</dd></div>
            <div><dt>Guests</dt><dd>{event.guestCount}</dd></div>
            <div><dt>Booking</dt><dd><span className="status-pill status-pill--confirmed">Confirmed · date secured</span></dd></div>
          </dl>
        </div>
      </header>
      <section aria-labelledby="modules-h" className="section">
        <h2 id="modules-h" className="section__title section__title--small">Planning</h2>
        <p className="field-hint">
          Your workspace was created from the confirmed booking. The planning tools below are part of the next development phase and are not available yet.
        </p>
        <ul className="module-grid">
          {event.planningModules.map((m) => (
            <li key={m.key} className="module-card" aria-disabled="true">
              <h3>{MODULE_LABELS[m.key]}</h3>
              <p className="status-pill status-pill--neutral">{m.status === 'NOT_AVAILABLE_YET' ? 'Not available yet' : 'Not started'}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
