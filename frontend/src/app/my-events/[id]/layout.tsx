import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { WorkspaceShell } from '@/components/workspace/WorkspaceShell';
import { requireUser } from '@/lib/require-user';
import { getCurrentUser, getWorkspace } from '@/lib/server-api';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser().catch(() => null);
  const w = user ? await getWorkspace((await params).id).catch(() => null) : null;
  return { title: w ? w.name : 'My event' };
}

/**
 * The one workspace shell: identity, persistent section navigation and shared context (role,
 * autosave state, undo). Every section renders inside it, so moving between them keeps one plan.
 */
export default async function WorkspaceLayout({ params, children }: { params: Promise<{ id: string }>; children: ReactNode }) {
  const { id } = await params;
  const asked = getWorkspace(id); // at the same time as who is asking, so that the event is there sooner
  asked.catch(() => undefined); // signed out: `requireUser` leads to the sign-in page
  const user = await requireUser(`/my-events/${id}`);
  const workspace = await asked;
  if (!workspace) notFound();
  return <WorkspaceShell workspace={workspace} userId={user.id}>{children}</WorkspaceShell>;
}
