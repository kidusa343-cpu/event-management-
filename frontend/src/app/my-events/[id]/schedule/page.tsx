import { ScheduleBoard } from '@/components/workspace/ScheduleBoard';
import { getPlan, getSchedule } from '@/lib/server-api';
import { loadSection } from '@/lib/workspace-server';

export default async function SchedulePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [entries, plan] = await loadSection(id, () => Promise.all([getSchedule(id), getPlan(id)]));
  const items = plan.items.filter((i) => i.status === 'SELECTED').map((i) => ({ id: i.id, title: i.title }));
  return (
    <>
      <div className="ws-head">
        <div>
          <h2>Schedule</h2>
          <p>Every activity, appointment, setup, vendor arrival, journey and deadline — across as many days as your event needs, each with its own place.</p>
        </div>
      </div>
      <ScheduleBoard entries={entries} items={items} />
    </>
  );
}
