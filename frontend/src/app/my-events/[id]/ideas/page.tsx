import { IdeasBoard } from '@/components/workspace/IdeasBoard';
import { getIdeas } from '@/lib/server-api';
import { loadSection } from '@/lib/workspace-server';

export default async function IdeasPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ideas, collections } = await loadSection(id, () => getIdeas(id));
  return (
    <>
      <div className="ws-head">
        <div>
          <h2>Ideas & inspiration</h2>
          <p>A moodboard for the look and feel: photos you love on the marketplace, your own pictures, links and notes. Group them into collections and mark what you’re considering.</p>
        </div>
      </div>
      <IdeasBoard ideas={ideas} collections={collections} />
    </>
  );
}
