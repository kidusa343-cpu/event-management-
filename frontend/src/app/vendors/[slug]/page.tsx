import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { VendorProfile } from '@/components/VendorProfile';
import { getVendor } from '@/lib/server-api';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const vendor = await getVendor((await params).slug);
  return vendor ? { title: vendor.name, description: vendor.tagline } : { title: 'Vendor not found' };
}

export default async function VendorPage({ params }: Props) {
  const vendor = await getVendor((await params).slug);
  if (!vendor) notFound();
  return <VendorProfile vendor={vendor} />;
}
