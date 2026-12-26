import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { VENDOR_CATEGORY_INFO, vendorCategoryFromSlug } from '@event-platform/shared';
import { VendorCategoryView, type SearchParams } from '@/components/market/VendorCategoryView';
import { workspaceMarketBase } from '@/lib/market-links';

type Props = { params: Promise<{ id: string; category: string }>; searchParams: Promise<SearchParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const category = vendorCategoryFromSlug((await params).category);
  return { title: category ? VENDOR_CATEGORY_INFO[category].label : 'Not found' };
}

/** One vendor category's listings, inside the event. */
export default async function WorkspaceCategoryPage({ params, searchParams }: Props) {
  const { id, category: slug } = await params;
  const category = vendorCategoryFromSlug(slug);
  if (!category) notFound();
  return <VendorCategoryView category={category} params={await searchParams} base={workspaceMarketBase(id)} />;
}
