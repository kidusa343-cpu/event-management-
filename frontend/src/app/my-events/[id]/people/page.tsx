import { PeopleBoard } from '@/components/workspace/PeopleBoard';
import { SuggestionInbox } from '@/components/workspace/SuggestionInbox';
import { getPeople, getSuggestions } from '@/lib/server-api';
import { loadSection } from '@/lib/workspace-server';

export default async function PeoplePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [people, suggestions] = await loadSection(id, () => Promise.all([getPeople(id), getSuggestions(id)]));
  return (
    <>
      <div className="ws-head">
        <div>
          <h2>People & suggestions</h2>
          <p>Invite family, friends or a planner to help. Everyone can contribute; the owner makes the final decisions. Suggestions wait here until the owner approves, declines or asks for changes.</p>
        </div>
      </div>
      <div className="ws-grid">
        <div className="ws-span-6 ws-stack"><SuggestionInbox suggestions={suggestions} /></div>
        <div className="ws-span-6 ws-stack"><PeopleBoard people={people} /></div>
      </div>
    </>
  );
}
