import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { VendorOptionProfile } from '@/components/VendorOptionProfile';
import { marketLinks, workspaceMarketBase } from '@/lib/market-links';
import { getVendor } from '@/lib/server-api';

type Props = { params: Promise<{ id: string; slug: string; option: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, option } = await params;
  const vendor = await getVendor(slug);
  const found = vendor?.services.find((s) => s.slug === option);
  return { title: vendor && found ? `${found.name} · ${vendor.name}` : 'Not found' };
}

export default async function WorkspaceOptionPage({ params, searchParams }: Props) {
  const { id, slug, option } = await params;
  const vendor = await getVendor(slug);
  const found = vendor?.services.find((s) => s.slug === option);
  if (!vendor || !found) notFound();
  const base = workspaceMarketBase(id);
  // A vendor with a single option shows it on its profile (keeping "book this item" links working).
  if (vendor.services.length === 1) {
    const item = (await searchParams)['plan_item'];
    redirect(`${marketLinks(base).vendor(vendor.slug)}${typeof item === 'string' && /^[0-9a-f-]{36}$/i.test(item) ? `?plan_item=${item}` : ''}`);
  }
  return <VendorOptionProfile vendor={vendor} option={found} base={base} />;
}
