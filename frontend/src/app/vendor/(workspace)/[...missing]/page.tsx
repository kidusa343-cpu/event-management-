import { notFound } from 'next/navigation';
import { requireBusiness } from '@/lib/business-server';
import { vendorLinks } from '@/lib/business';

/** Any other address under /vendor: "not found", inside the vendor website. */
export default async function VendorMissingPage() {
  await requireBusiness(vendorLinks.dashboard);
  notFound();
}
