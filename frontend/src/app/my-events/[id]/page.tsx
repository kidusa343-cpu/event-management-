import { redirect } from 'next/navigation';

export default async function WorkspaceIndex({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/my-events/${(await params).id}/overview`);
}
