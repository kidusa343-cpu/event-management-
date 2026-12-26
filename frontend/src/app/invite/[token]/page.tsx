import type { Metadata } from 'next';
import Link from 'next/link';
import { WORKSPACE_EVENT_TYPE_LABELS, WORKSPACE_ROLE_LABELS } from '@event-platform/shared';
import { AcceptInvitationButton } from '@/components/workspace/AcceptInvitationButton';
import { getCurrentUser, getInvitationPreview } from '@/lib/server-api';
import { ROLE_DESCRIPTIONS, shortDate } from '@/lib/workspace-format';

export const metadata: Metadata = { title: 'Invitation', robots: { index: false, follow: false } };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [preview, user] = await Promise.all([getInvitationPreview(token), getCurrentUser().catch(() => null)]);
  const here = `/invite/${encodeURIComponent(token)}`;

  return (
    <div className="container section section--narrow">
      {!preview ? (
        <div className="ws-empty">
          <h1 className="ws-title">This invitation isn’t valid</h1>
          <p>It may have expired, been revoked or already used. Ask the person who invited you for a new link.</p>
          <Link prefetch={false} href="/my-events" className="button button--ghost">My events</Link>
        </div>
      ) : (
        <div className="ws-card ws-stack">
          <p className="eyebrow">You’re invited</p>
          <h1 className="display display--dark">{preview.workspaceName}</h1>
          <p>
            {preview.invitedBy} invited you to help plan this {WORKSPACE_EVENT_TYPE_LABELS[preview.eventType].toLowerCase()} as <strong>{WORKSPACE_ROLE_LABELS[preview.role].toLowerCase()}</strong>.
          </p>
          <p className="ws-muted">{ROLE_DESCRIPTIONS[preview.role]} Valid until {shortDate(preview.expiresAt)}.</p>
          {user ? (
            <AcceptInvitationButton token={token} />
          ) : (
            <>
            <div className="ws-row">
              <Link prefetch={false} href={`/login?next=${encodeURIComponent(here)}`} className="button button--primary">Sign in to accept</Link>
              <Link prefetch={false} href="/register" className="button button--ghost">Create an account</Link>
            </div>
            <p className="ws-muted">New here? After creating and verifying your account, open this invitation link again.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
