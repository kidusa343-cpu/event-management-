import type { Metadata } from 'next';
import { CreateWorkspaceWizard } from '@/components/workspace/CreateWorkspaceWizard';
import { requireUser } from '@/lib/require-user';

export const metadata: Metadata = { title: 'Start planning' };

export default async function NewEventPage() {
  await requireUser('/my-events/new');
  return (
    <div className="container section section--narrow">
      <p className="eyebrow">Start planning</p>
      <h1 className="display display--dark">What are you planning?</h1>
      <CreateWorkspaceWizard />
    </div>
  );
}
