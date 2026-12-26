import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { VendorOptionProfile } from '@/components/VendorOptionProfile';
import { getVendor } from '@/lib/server-api';

type Props = { params: Promise<{ slug: string; option: string }> };

async function load(params: Props['params']) {
  const { slug, option } = await params;
  const vendor = await getVendor(slug);
  const found = vendor?.services.find((s) => s.slug === option);
  return vendor && found ? { vendor, option: found } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await load(params);
  return page
    ? { title: `${page.option.name} · ${page.vendor.name}`, description: page.option.subtitle || page.option.description }
    : { title: 'Not found' };
}

export default async function VendorOptionPage({ params }: Props) {
  const page = await load(params);
  if (!page) notFound();
  // A vendor with a single option shows it on its profile; there is nothing to choose between.
  if (page.vendor.services.length === 1) permanentRedirect(`/vendors/${page.vendor.slug}`);
  return <VendorOptionProfile vendor={page.vendor} option={page.option} />;
}
