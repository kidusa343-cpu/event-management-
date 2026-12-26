import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { OutsideEvents } from '@/components/planning/OutsideEvents';
import { lastPlannedEvent, myPlanningHref } from '@/lib/planning';
import { getCurrentUser, getWorkspaces } from '@/lib/server-api';

export const metadata: Metadata = { title: 'My Planning' };

/** Opens the plan of the event the customer last worked on; without any event, explains how to start one. */
export default async function PlanningPage() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) redirect('/login?next=%2Fplanning');
  const event = lastPlannedEvent(await getWorkspaces());
  if (event) redirect(myPlanningHref(event.id));

  return (
    <div className="container section">
      <header className="section__header">
        <p className="eyebrow">My Planning</p>
        <h1 className="display display--dark">Your plan starts with an event</h1>
      </header>
      <div className="ws-empty">
        <p>Create an event, then add venues, food, vehicles and more to My Choices or Maybe. They appear here with their photos, details and exact prices, and the total adds itself up.</p>
        <Link prefetch={false} href="/my-events/new" className="button button--primary">Start planning an event</Link>
      </div>
      <OutsideEvents />
    </div>
  );
}
