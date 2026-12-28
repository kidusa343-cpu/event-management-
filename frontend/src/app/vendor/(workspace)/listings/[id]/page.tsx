import type { Metadata } from 'next';
import { LISTING_SECTIONS, type ListingSection } from '@event-platform/shared';
import { ListingEditor } from '@/components/vendor/ListingEditor';
import { vendorLinks } from '@/lib/business';
import { getListing, requireBusiness } from '@/lib/business-server';
import '@/styles/marketplace.css';

export const metadata: Metadata = { title: 'Edit listing' };

export default async function VendorListingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ section?: string | string[] }> }) {
  const [{ id }, { section }] = await Promise.all([params, searchParams]);
  const { business } = await requireBusiness(vendorLinks.listing(id));
  const listing = await getListing(business.id, id);
  // A draft opens where something is still missing; a finished listing opens on its first part.
  const start = listing.status === 'DRAFT' ? listing.checklist.find((c) => !c.done)?.section : undefined;
  const opened = LISTING_SECTIONS.includes(section as ListingSection) ? (section as ListingSection) : (start ?? 'details');
  return <div className="vd-page"><ListingEditor key={listing.id} listing={listing} section={opened} /></div>;
}
