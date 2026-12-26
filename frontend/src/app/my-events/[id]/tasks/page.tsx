import { TaskBoard } from '@/components/workspace/TaskBoard';
import { getPeople, getTaskSuggestions, getTasks } from '@/lib/server-api';
import { loadSection } from '@/lib/workspace-server';

export default async function TasksPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [tasks, suggestions, people] = await loadSection(id, () => Promise.all([getTasks(id), getTaskSuggestions(id), getPeople(id)]));
  const assignees = people.members.filter((m) => m.role !== 'VIEWER').map((m) => ({ id: m.userId, displayName: m.displayName }));
  return (
    <>
      <div className="ws-head">
        <div>
          <h2>Tasks</h2>
          <p>Only what you need. Add your own tasks, or pick from a few suggestions for this kind of event — nothing is forced on you.</p>
        </div>
      </div>
      <TaskBoard tasks={tasks} suggestions={suggestions} assignees={assignees} />
    </>
  );
}
