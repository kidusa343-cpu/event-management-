import { Checklist } from '@/components/workspace/Checklist';
import { getPeople, getTaskSuggestions, getTasks, getWorkspace } from '@/lib/server-api';
import { eventTypeLabel } from '@/lib/workspace-format';
import { loadSection } from '@/lib/workspace-server';

/** The event's one checklist: what its kind commonly needs and whatever the customer adds. */
export default async function ChecklistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [workspace, tasks, removed, people] = await loadSection(id, () => Promise.all([getWorkspace(id), getTasks(id), getTaskSuggestions(id), getPeople(id)]));
  const assignees = people.members.filter((m) => m.role !== 'VIEWER').map((m) => ({ id: m.userId, displayName: m.displayName }));
  return (
    <>
      <div className="ws-head">
        <div>
          <h2>Checklist</h2>
          <p>
            Suggested for your {workspace ? eventTypeLabel(workspace).toLowerCase() : 'event'}. Keep what you need, remove what you don’t and add what’s missing.
            What you choose or book for this event ticks itself off.
          </p>
        </div>
      </div>
      <Checklist tasks={tasks} removed={removed} assignees={assignees} />
    </>
  );
}
