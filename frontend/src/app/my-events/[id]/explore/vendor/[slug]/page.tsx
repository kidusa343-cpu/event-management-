import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { VendorProfile } from '@/components/VendorProfile';
import { workspaceMarketBase } from '@/lib/market-links';
import { getVendor } from '@/lib/server-api';

type Props = { params: Promise<{ id: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const vendor = await getVendor((await params).slug);
  return { title: vendor?.name ?? 'Vendor not found' };
}

export default async function WorkspaceVendorPage({ params }: Props) {
  const { id, slug } = await params;
  const vendor = await getVendor(slug);
  if (!vendor) notFound();
  return <VendorProfile vendor={vendor} base={workspaceMarketBase(id)} />;
}
