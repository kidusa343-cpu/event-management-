import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { VenueView } from '@/components/market/VenueView';
import { getVenue } from '@/lib/server-api';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const venue = await getVenue((await params).slug);
  return { title: venue?.name ?? 'Venue not found' };
}

export default async function VenuePage({ params }: Props) {
  const venue = await getVenue((await params).slug);
  if (!venue) notFound();
  return <VenueView venue={venue} />;
}
