import type { Metadata } from 'next';
import { NotificationCenter } from '@/components/workspace/NotificationCenter';
import { requireUser } from '@/lib/require-user';
import { getNotificationPreferences, getNotifications } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Notifications' };

export default async function NotificationsPage() {
  await requireUser('/notifications');
  const [list, preferences] = await Promise.all([getNotifications(), getNotificationPreferences()]);
  return (
    <div className="container section section--narrow">
      <p className="eyebrow">My events</p>
      <h1 className="display display--dark">Notifications</h1>
      <NotificationCenter list={list} preferences={preferences} />
    </div>
  );
}
