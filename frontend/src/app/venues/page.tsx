import type { Metadata } from 'next';
import { VenuesView, type Params } from '@/components/market/VenuesView';

export const metadata: Metadata = { title: 'Venues' };

export default async function VenuesPage({ searchParams }: { searchParams: Promise<Params> }) {
  return <VenuesView params={await searchParams} />;
}
