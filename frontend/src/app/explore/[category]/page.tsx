import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { VENDOR_CATEGORY_INFO, vendorCategoryFromSlug } from '@event-platform/shared';
import { VendorCategoryView, type SearchParams } from '@/components/market/VendorCategoryView';
import { CATEGORY_PRESENTATION } from '@/lib/vendors';

type Props = { params: Promise<{ category: string }>; searchParams: Promise<SearchParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const category = vendorCategoryFromSlug((await params).category);
  return category ? { title: VENDOR_CATEGORY_INFO[category].label, description: CATEGORY_PRESENTATION[category].lede } : { title: 'Not found' };
}

export default async function VendorCategoryPage({ params, searchParams }: Props) {
  const slug = (await params).category;
  if (slug === 'venues') redirect('/venues'); // the venue marketplace has its own pages
  const category = vendorCategoryFromSlug(slug);
  if (!category) notFound();
  return <VendorCategoryView category={category} params={await searchParams} />;
}
