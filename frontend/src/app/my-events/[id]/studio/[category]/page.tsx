import { notFound, redirect } from 'next/navigation';
import { myPlanningHref } from '@/lib/planning';
import { categoryFromSlug } from '@/lib/workspace-format';

export default async function OldStudioCategoryPage({ params }: { params: Promise<{ id: string; category: string }> }) {
  const { id, category: slug } = await params;
  const category = categoryFromSlug(slug);
  if (!category) notFound();
  redirect(myPlanningHref(id, category));
}
