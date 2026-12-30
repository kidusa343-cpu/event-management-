import { notFound } from 'next/navigation';
import { FlightsView } from '@/components/market/FlightsView';
import { workspaceMarketBase } from '@/lib/market-links';
import { getPlan, getWorkspace } from '@/lib/server-api';
import { loadSection } from '@/lib/workspace-server';

export const metadata = { title: 'Flights' };

/** Flights to the event and back, searched and booked inside it. */
export default async function WorkspaceFlightsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const [workspace, plan] = await loadSection(id, () => Promise.all([getWorkspace(id), getPlan(id)]));
  if (!workspace) notFound();
  return <FlightsView base={workspaceMarketBase(id)} event={workspace} items={plan.items} params={await searchParams} />;
}
