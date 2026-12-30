import { ExploreHome } from '@/components/market/ExploreHome';
import { workspaceMarketBase } from '@/lib/market-links';
import { getWorkspace } from '@/lib/server-api';

export const metadata = { title: 'Explore' };

/** The ten categories, first thing, inside the event. */
export default async function WorkspaceExplorePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const workspace = await getWorkspace(id);
  return <ExploreHome base={workspaceMarketBase(id)} eventName={workspace?.name ?? 'your event'} params={await searchParams} />;
}
