'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { opaqueTokenSchema } from '@event-platform/shared';
import { ApiError, api, userMessageFor } from '@/lib/api-client';

type State = { kind: 'verifying' } | { kind: 'done' } | { kind: 'failed'; message: string };

/** Reads the token from the URL fragment (never sent to servers or logs) and redeems it once. */
export function VerifyEmail() {
  const [state, setState] = useState<State>({ kind: 'verifying' });

  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
    window.history.replaceState(null, '', window.location.pathname); // drop token from the URL bar/history
    let active = true;
    const redeem = opaqueTokenSchema.safeParse(token).success
      ? api.verifyEmail(token)
      : Promise.reject(new ApiError(400, 'INVALID_OR_EXPIRED_TOKEN', 'Malformed token')); // never sent to the API
    redeem
      .then(() => active && setState({ kind: 'done' }))
      .catch((error: unknown) => active && setState({ kind: 'failed', message: userMessageFor(error) }));
    return () => {
      active = false;
    };
  }, []);

  if (state.kind === 'verifying') return <p role="status">Verifying your email…</p>;
  if (state.kind === 'done') {
    return (
      <>
        <p role="status">Your email address is verified.</p>
        <p className="inline-actions">
          <Link href="/explore" className="button button--primary">Start planning</Link>
          <Link prefetch={false} href="/vendor/setup" className="button button--ghost">Set up my business</Link>
        </p>
      </>
    );
  }
  return <p role="alert">{state.message}</p>;
}
