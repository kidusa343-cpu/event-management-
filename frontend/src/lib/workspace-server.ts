import { notFound, redirect } from 'next/navigation';
import { ServerApiError } from './server-api';

/**
 * Loads a workspace section's data. Layouts and pages render in parallel, so each page guards itself:
 * not a member (the API answers 404 to hide the workspace's existence) → 404 page; signed out → sign in.
 */
export async function loadSection<T>(workspaceId: string, load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof ServerApiError) {
      if (error.status === 404 || error.status === 400) notFound();
      if (error.status === 401) redirect(`/login?next=${encodeURIComponent(`/my-events/${workspaceId}`)}`);
    }
    throw error;
  }
}
