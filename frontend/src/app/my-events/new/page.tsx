import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CreateWorkspaceWizard } from '@/components/workspace/CreateWorkspaceWizard';
import { getCurrentUser } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Start planning' };

export default async function NewEventPage() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) redirect('/login?next=%2Fmy-events%2Fnew');
  return (
    <div className="container section section--narrow">
      <p className="eyebrow">Start planning</p>
      <h1 className="display display--dark">What are you planning?</h1>
      <CreateWorkspaceWizard />
    </div>
  );
}
