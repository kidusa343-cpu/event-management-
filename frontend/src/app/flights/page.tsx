import type { Metadata } from 'next';
import { AIRLINE } from '@event-platform/shared';
import { AirlineView } from '@/components/market/AirlineView';
// The airline is shown like a vendor.
import '@/styles/marketplace.css';

export const metadata: Metadata = { title: AIRLINE, description: `Flights with ${AIRLINE} for you and your guests, planned with the rest of your event.` };

export default async function AirlinePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <AirlineView params={await searchParams} />;
}
