import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SuggestionThread } from '@/components/workspace/SuggestionThread';
import { getSuggestion } from '@/lib/server-api';
import { loadSection } from '@/lib/workspace-server';

export default async function SuggestionPage({ params }: { params: Promise<{ id: string; sid: string }> }) {
  const { id, sid } = await params;
  const suggestion = await loadSection(id, () => getSuggestion(id, sid));
  if (!suggestion) notFound();
  return (
    <div className="ws-stack">
      <p className="eyebrow"><Link prefetch={false} href={`/my-events/${id}/people`}>People & suggestions</Link></p>
      <SuggestionThread suggestion={suggestion} />
    </div>
  );
}
