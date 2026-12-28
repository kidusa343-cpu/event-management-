import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { OptionEditor } from '@/components/vendor/OptionEditor';
import { vendorLinks } from '@/lib/business';
import { getListing, requireBusiness } from '@/lib/business-server';

export const metadata: Metadata = { title: 'Edit option' };

export default async function VendorOptionPage({ params }: { params: Promise<{ id: string; optionId: string }> }) {
  const { id, optionId } = await params;
  const { business } = await requireBusiness(vendorLinks.option(id, optionId));
  const listing = await getListing(business.id, id);
  const option = listing.kind === 'VENDOR' ? listing.options.find((o) => o.id === optionId) : undefined;
  if (listing.kind !== 'VENDOR' || !option) notFound();
  return <div className="vd-page"><OptionEditor key={option.id} listing={listing} option={option} /></div>;
}
