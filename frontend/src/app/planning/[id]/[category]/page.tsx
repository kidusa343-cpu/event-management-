import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PLAN_CATEGORY_LABELS } from '@event-platform/shared';
import { CategoryBoard } from '@/components/workspace/CategoryBoard';
import { getPlan } from '@/lib/server-api';
import { myPlanningHref, planningExploreHref } from '@/lib/planning';
import { categoryFromSlug } from '@/lib/workspace-format';
import { loadSection } from '@/lib/workspace-server';

export default async function StudioCategoryPage({ params }: { params: Promise<{ id: string; category: string }> }) {
  const { id, category: slug } = await params;
  const category = categoryFromSlug(slug);
  if (!category) notFound();
  const plan = await loadSection(id, () => getPlan(id));
  const items = plan.items.filter((i) => i.category === category);
  const label = PLAN_CATEGORY_LABELS[category];

  return (
    <>
      <div className="ws-head">
        <div>
          <p className="eyebrow"><Link prefetch={false} href={myPlanningHref(id)}>← All of this plan</Link></p>
          <h2>{label}</h2>
          <p>
            {category === 'VENUES'
              ? 'Compare the venues you picked. A venue is priced once its date, period and guests are set.'
              : 'Compare what you picked. Explore adds more with its exact package and price, and brings you back here with everything kept.'}
          </p>
        </div>
        <div className="ws-head__actions">
          <Link prefetch={false} href={planningExploreHref(id, category)} className="button button--primary button--small">Explore {label.toLowerCase()}</Link>
        </div>
      </div>
      <div className="ws-stack">
        <CategoryBoard category={category} items={items} />
      </div>
    </>
  );
}
