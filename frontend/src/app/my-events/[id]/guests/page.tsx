import { GuestBoard } from '@/components/workspace/GuestBoard';
import { getGuests } from '@/lib/server-api';
import { loadSection } from '@/lib/workspace-server';

export default async function GuestsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const list = await loadSection(id, () => getGuests(id));
  return (
    <>
      <div className="ws-head">
        <div>
          <h2>Guests</h2>
          <p>Who’s coming, in which group, plus-ones and dietary needs. Add people one by one or import a spreadsheet (CSV), and export it any time.</p>
        </div>
      </div>
      <GuestBoard list={list} />
    </>
  );
}
