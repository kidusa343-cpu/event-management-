import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { BrowseBar } from '@/components/planning/BrowseBar';
import { PlanningProvider } from '@/components/planning/PlanningContext';
import { workspaceMarketBase } from '@/lib/market-links';
import { plannedListings, planningTotals, type PlanningEvent } from '@/lib/planning';
import { getPlan, getWorkspace } from '@/lib/server-api';
import { loadSection } from '@/lib/workspace-server';
// The marketplace's own styles: these are the same pages, shown inside the event.
import '@/styles/marketplace.css';

/**
 * Browsing inside one event. Every marketplace page (categories, listings, venue and vendor pages)
 * is shown here with links that stay inside the event, the small browse bar on top, and what is
 * already in the plan — so choosing, booking and My Planning are one place.
 */
export default async function WorkspaceExploreLayout({ params, children }: { params: Promise<{ id: string }>; children: ReactNode }) {
  const { id } = await params;
  const [workspace, plan] = await Promise.all([loadSection(id, () => getWorkspace(id)), loadSection(id, () => getPlan(id))]);
  if (!workspace) notFound();
  const active = workspace.status === 'ACTIVE';
  const can = (a: string) => active && (workspace.actions as readonly string[]).includes(a);
  const planning: PlanningEvent = {
    id: workspace.id,
    name: workspace.name,
    base: workspaceMarketBase(workspace.id),
    canDecide: can('plan:decide'),
    canSave: can('plan:save'),
    canSuggest: can('suggestions:create'),
    planned: plannedListings(plan.items),
    choices: plan.items.filter((i) => i.status === 'SELECTED').length,
    maybe: plan.items.filter((i) => i.status === 'SAVED').length,
    totals: planningTotals(plan.budget),
  };
  return (
    <PlanningProvider plan={planning}>
      <Suspense fallback={null}>
        <BrowseBar />
      </Suspense>
      <div className="browse-body">{children}</div>
    </PlanningProvider>
  );
}
