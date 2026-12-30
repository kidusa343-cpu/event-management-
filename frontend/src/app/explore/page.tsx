import type { Metadata } from 'next';
import { ExploreHome } from '@/components/market/ExploreHome';

export const metadata: Metadata = {
  title: 'Explore',
  description: 'Venues, caterers, transport, decor, photography, rentals, stays, entertainment and experiences for your event.',
};

export default async function ExplorePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ExploreHome params={await searchParams} />;
}
