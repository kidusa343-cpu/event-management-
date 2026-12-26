import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { VenueView } from '@/components/market/VenueView';
import { workspaceMarketBase } from '@/lib/market-links';
import { getVenue } from '@/lib/server-api';

type Props = { params: Promise<{ id: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const venue = await getVenue((await params).slug);
  return { title: venue?.name ?? 'Venue not found' };
}

export default async function WorkspaceVenuePage({ params }: Props) {
  const { id, slug } = await params;
  const venue = await getVenue(slug);
  if (!venue) notFound();
  return <VenueView venue={venue} base={workspaceMarketBase(id)} />;
}
