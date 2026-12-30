'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { PublicUser } from '@event-platform/shared';
import { ApiError, api, userMessageFor } from '@/lib/api-client';

type State =
  | { kind: 'loading' }
  | { kind: 'anonymous' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; user: PublicUser };

/** `emailOff`: the platform sends no email, so there is nothing to say about confirming the address. */
export function AccountPanel({ emailOff = false }: { emailOff?: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .me()
      .then((user) => active && setState({ kind: 'ready', user }))
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) setState({ kind: 'anonymous' });
        else setState({ kind: 'error', message: userMessageFor(error) });
      });
    return () => {
      active = false;
    };
  }, []);

  async function logout() {
    setBusy(true);
    try {
      await api.logout();
      setState({ kind: 'anonymous' });
      router.refresh();
    } catch (error) {
      setNotice(userMessageFor(error));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    try {
      await api.resendVerification();
      setNotice('Verification email sent.');
    } catch (error) {
      setNotice(userMessageFor(error));
    } finally {
      setBusy(false);
    }
  }

  switch (state.kind) {
    case 'loading':
      return <p role="status">Loading your account…</p>;
    case 'anonymous':
      return (
        <p>
          You are not signed in. <Link href="/login">Sign in</Link>
        </p>
      );
    case 'error':
      return <p role="alert">{state.message}</p>;
    case 'ready': {
      const { user } = state;
      return (
        <section aria-labelledby="account-heading">
          <h2 id="account-heading">Signed in as {user.displayName}</h2>
          <dl>
            <dt>Email</dt>
            <dd>{user.email}</dd>
            {!emailOff && (
              <>
                <dt>Email verified</dt>
                <dd>{user.emailVerified ? 'Yes' : 'No'}</dd>
              </>
            )}
          </dl>
          {!emailOff && !user.emailVerified && (
            <button type="button" className="button button--secondary button--small" onClick={resend} disabled={busy}>Resend verification email</button>
          )}
          <button type="button" className="button button--secondary button--small" onClick={logout} disabled={busy}>Sign out</button>
          {notice && <p role="status">{notice}</p>}
        </section>
      );
    }
  }
}
