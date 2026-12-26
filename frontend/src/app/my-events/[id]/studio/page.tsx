import { redirect } from 'next/navigation';
import { myPlanningHref } from '@/lib/planning';

/** My Planning moved to the main navigation; older links and bookmarks still arrive at the right event. */
export default async function OldStudioPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(myPlanningHref((await params).id));
}
