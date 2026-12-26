import { VenuesView, type Params } from '@/components/market/VenuesView';
import { workspaceMarketBase } from '@/lib/market-links';

export const metadata = { title: 'Venues' };

export default async function WorkspaceVenuesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Params> }) {
  const { id } = await params;
  return <VenuesView params={await searchParams} base={workspaceMarketBase(id)} />;
}
