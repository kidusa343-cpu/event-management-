'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { INVITABLE_ROLES, WORKSPACE_ROLE_LABELS, canGrantRole, type InvitableRole, type WorkspaceMember } from '@event-platform/shared';
import { workspaceApi } from '@/lib/workspace-api';
import { ROLE_DESCRIPTIONS, fieldText, shortDate } from '@/lib/workspace-format';
import { useWorkspace } from './WorkspaceContext';

interface Invitation {
  id: string;
  channel: 'ACCOUNT' | 'PHONE' | 'LINK';
  role: InvitableRole;
  target: string | null;
  status: string;
  expiresAt: string;
  invitedBy: { displayName: string } | null;
}

function InviteForm() {
  const { workspace, save } = useWorkspace();
  const [channel, setChannel] = useState<'ACCOUNT' | 'PHONE' | 'LINK'>('ACCOUNT');
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const roles = INVITABLE_ROLES.filter((r) => canGrantRole(workspace.role, r));

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const role = String(f.get('role')) as InvitableRole;
    const target = fieldText(f, 'target');
    if (channel !== 'LINK' && !target) return setError(channel === 'ACCOUNT' ? 'Enter their email address.' : 'Enter their phone number.');
    setError(null);
    const body = channel === 'ACCOUNT' ? { channel, email: target!, role } : channel === 'PHONE' ? { channel, phone: target!, role } : { channel, role };
    const r = await save(() => workspaceApi.invite(workspace.id, body), { toast: 'Invitation created' });
    if (r) {
      setLink(r.link);
      setCopied(false);
      form.reset();
    }
  }

  return (
    <section className="ws-card ws-stack" aria-labelledby="invite-title">
      <h3 id="invite-title" className="ws-card__title">Invite someone</h3>
      <div className="ws-row" role="group" aria-label="How to invite">
        <button type="button" className="chip" aria-pressed={channel === 'ACCOUNT'} onClick={() => setChannel('ACCOUNT')}>By email (their account)</button>
        <button type="button" className="chip" aria-pressed={channel === 'PHONE'} onClick={() => setChannel('PHONE')}>By phone</button>
        <button type="button" className="chip" aria-pressed={channel === 'LINK'} onClick={() => setChannel('LINK')}>Invitation link</button>
      </div>
      <form className="ws-form" onSubmit={onSubmit} aria-label="Invite someone" noValidate>
        <div className="ws-form__grid">
          {channel !== 'LINK' && (
            <div className="field">
              <label htmlFor="inv-target">{channel === 'ACCOUNT' ? 'Their email' : 'Their phone number'}</label>
              <input id="inv-target" name="target" type={channel === 'ACCOUNT' ? 'email' : 'tel'} placeholder={channel === 'PHONE' ? '+251 9…' : ''} required />
            </div>
          )}
          <div className="field">
            <label htmlFor="inv-role">Role</label>
            <select id="inv-role" name="role" defaultValue="EDITOR">
              {roles.map((r) => <option key={r} value={r}>{WORKSPACE_ROLE_LABELS[r]}</option>)}
            </select>
          </div>
        </div>
        <ul className="ws-list ws-muted">{roles.map((r) => <li key={r}><strong>{WORKSPACE_ROLE_LABELS[r]}:</strong> {ROLE_DESCRIPTIONS[r]}</li>)}</ul>
        <p className="ws-muted">
          {channel === 'ACCOUNT' && 'If they have an account with that email, the invitation appears in their notifications. You also get a link to send them.'}
          {channel === 'PHONE' && 'We don’t send text messages: you get a link to send them yourself, by SMS or chat.'}
          {channel === 'LINK' && 'Anyone with the link can join with this role until it expires (14 days) or you revoke it.'}
        </p>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="ws-form__actions"><button type="submit" className="button button--primary button--small">Create invitation</button></div>
      </form>
      {link && (
        <div className="notice notice--success" role="status">
          <p>Send this link. It’s shown only once.</p>
          <div className="ws-link-box">
            <label className="visually-hidden" htmlFor="inv-link">Invitation link</label>
            <input id="inv-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
            <button
              type="button"
              className="button button--secondary button--small"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  setCopied(true);
                } catch {
                  setCopied(false);
                }
              }}
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function MemberRow({ member }: { member: WorkspaceMember }) {
  const { workspace, userId, can, save } = useWorkspace();
  const manage = can('members:manage') && member.role !== 'OWNER' && member.userId !== userId;
  return (
    <li className="ws-row ws-row--between">
      <span className="ws-row">
        <span className="ws-avatar" aria-hidden="true">{member.displayName.slice(0, 1).toUpperCase()}</span>
        <span>
          <strong>{member.displayName}{member.userId === userId ? ' (you)' : ''}</strong>
          <br />
          <span className="ws-muted">{WORKSPACE_ROLE_LABELS[member.role]} · joined {shortDate(member.joinedAt)}</span>
        </span>
      </span>
      {manage && (
        <span className="ws-row">
          <label className="visually-hidden" htmlFor={`role-${member.userId}`}>Role of {member.displayName}</label>
          <select
            id={`role-${member.userId}`}
            className="ws-task__status"
            value={member.role}
            onChange={(e) => void save(() => workspaceApi.changeRole(workspace.id, member.userId, e.target.value as InvitableRole), { toast: `${member.displayName} is now ${WORKSPACE_ROLE_LABELS[e.target.value as InvitableRole].toLowerCase()}` })}
          >
            {INVITABLE_ROLES.map((r) => <option key={r} value={r}>{WORKSPACE_ROLE_LABELS[r]}</option>)}
          </select>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              if (window.confirm(`Remove ${member.displayName} from this event?`)) void save(async () => { await workspaceApi.removeMember(workspace.id, member.userId); return true; }, { toast: `${member.displayName} removed` });
            }}
          >
            Remove
          </button>
        </span>
      )}
    </li>
  );
}

export function PeopleBoard({ people }: { people: { members: WorkspaceMember[]; invitations: Invitation[] } }) {
  const { workspace, can, save } = useWorkspace();
  const router = useRouter();
  const pending = people.invitations.filter((i) => i.status === 'PENDING');

  return (
    <>
      <section className="ws-card" aria-labelledby="members-title">
        <h3 id="members-title" className="ws-card__title">Planning together</h3>
        <ul className="ws-list">{people.members.map((m) => <MemberRow key={m.userId} member={m} />)}</ul>
        {workspace.role !== 'OWNER' && (
          <div className="ws-card__foot">
            <button
              type="button"
              className="link-button"
              onClick={async () => {
                if (!window.confirm('Leave this event? You’ll need a new invitation to come back.')) return;
                const ok = await save(async () => { await workspaceApi.leave(workspace.id); return true; }, { refresh: false });
                if (ok) router.push('/my-events');
              }}
            >
              Leave this event
            </button>
          </div>
        )}
      </section>
      {can('members:invite') && workspace.status === 'ACTIVE' && <InviteForm />}
      {can('members:invite') && pending.length > 0 && (
        <section className="ws-card" aria-labelledby="pending-title">
          <h3 id="pending-title" className="ws-card__title">Open invitations</h3>
          <ul className="ws-list">
            {pending.map((i) => (
              <li key={i.id} className="ws-row ws-row--between">
                <span>
                  {i.target ?? 'Invitation link'} <span className="ws-muted">· {WORKSPACE_ROLE_LABELS[i.role]} · until {shortDate(i.expiresAt)}{i.invitedBy ? ` · from ${i.invitedBy.displayName}` : ''}</span>
                </span>
                <button type="button" className="link-button" onClick={() => void save(async () => { await workspaceApi.revokeInvitation(workspace.id, i.id); return true; }, { toast: 'Invitation revoked' })}>
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
