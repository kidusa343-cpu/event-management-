import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { NotificationCenter } from '@/components/workspace/NotificationCenter';
import { getCurrentUser, getNotificationPreferences, getNotifications } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Notifications' };

export default async function NotificationsPage() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) redirect('/login?next=%2Fnotifications');
  const [list, preferences] = await Promise.all([getNotifications(), getNotificationPreferences()]);
  return (
    <div className="container section section--narrow">
      <p className="eyebrow">My events</p>
      <h1 className="display display--dark">Notifications</h1>
      <NotificationCenter list={list} preferences={preferences} />
    </div>
  );
}
