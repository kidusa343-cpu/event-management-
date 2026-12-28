import { redirect } from 'next/navigation';
import type { PublicUser } from '@event-platform/shared';
import { getCurrentUser } from './server-api';

/**
 * The signed-in user for a private page. Only a real "not signed in" (401) leads to the sign-in page.
 * Any other failure (the API is busy, limited or down) is thrown to the error page: a customer who is
 * signed in must never be sent to sign in again because one request failed.
 */
export async function requireUser(next: string): Promise<PublicUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}
