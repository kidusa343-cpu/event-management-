'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { NOTIFICATION_KINDS, NOTIFICATION_KIND_LABELS, type Notification, type NotificationKind } from '@event-platform/shared';
import { userMessageFor } from '@/lib/api-client';
import { workspaceApi, workspaceMessageFor } from '@/lib/workspace-api';
import { relativeTime } from '@/lib/workspace-format';

export function NotificationCenter({ list, preferences }: { list: { notifications: Notification[]; unread: number }; preferences: Record<NotificationKind, boolean> }) {
  const router = useRouter();
  const [prefs, setPrefs] = useState(preferences);
  const [error, setError] = useState<string | null>(null);
  const now = new Date();

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      setError(workspaceMessageFor(e, userMessageFor));
    }
  }

  return (
    <div className="ws-stack">
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      <div className="ws-row ws-row--between">
        <p className="ws-muted">{list.unread ? `${list.unread} unread` : 'You’re all caught up.'}</p>
        {list.unread > 0 && <button type="button" className="button button--ghost button--small" onClick={() => void run(() => workspaceApi.markAllRead())}>Mark all as read</button>}
      </div>
      {list.notifications.length === 0 ? (
        <div className="ws-empty"><h2 className="ws-title">Nothing yet</h2><p>Invitations, suggestions, decisions, assigned tasks, deadlines and price changes from your events appear here.</p></div>
      ) : (
        <ul className="ws-thread ws-notifications">
          {list.notifications.map((n) => (
            <li key={n.id} data-unread={!n.readAt}>
              <p className="ws-row ws-row--between">
                <span className="ws-muted">{NOTIFICATION_KIND_LABELS[n.kind]} · {relativeTime(n.createdAt, now)}</span>
                {!n.readAt && <button type="button" className="link-button" onClick={() => void run(() => workspaceApi.markRead(n.id))}>Mark as read</button>}
              </p>
              <p>
                {n.href ? (
                  <Link prefetch={false} href={n.href} onClick={() => { if (!n.readAt) void workspaceApi.markRead(n.id).catch(() => undefined); }}><strong>{n.title}</strong></Link>
                ) : (
                  <strong>{n.title}</strong>
                )}
              </p>
              {n.body && <p className="ws-idea__note">{n.body}</p>}
            </li>
          ))}
        </ul>
      )}
      <details className="ws-card ws-more">
        <summary>What to notify me about</summary>
        <ul className="ws-list">
          {NOTIFICATION_KINDS.map((k) => (
            <li key={k}>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={prefs[k]}
                  onChange={(e) => {
                    const value = e.target.checked;
                    setPrefs((p) => ({ ...p, [k]: value }));
                    void run(async () => setPrefs(await workspaceApi.setPreferences({ [k]: value })));
                  }}
                />
                {NOTIFICATION_KIND_LABELS[k]}
              </label>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
