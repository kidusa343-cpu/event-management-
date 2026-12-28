import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { OptionEditor } from '@/components/vendor/OptionEditor';
import { vendorLinks } from '@/lib/business';
import { getListing, requireBusiness } from '@/lib/business-server';

export const metadata: Metadata = { title: 'Add an option' };

export default async function NewOptionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { business, can } = await requireBusiness(vendorLinks.newOption(id));
  const listing = await getListing(business.id, id);
  if (listing.kind !== 'VENDOR') notFound();
  if (!can.edit) redirect(vendorLinks.listing(id, 'pricing'));
  return <div className="vd-page"><OptionEditor listing={listing} option={null} /></div>;
}
