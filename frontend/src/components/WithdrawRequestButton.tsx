'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, userMessageFor } from '@/lib/api-client';

export function WithdrawRequestButton({ id }: { id: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function withdraw() {
    setBusy(true);
    setError(null);
    try {
      await api.withdrawBookingRequest(id);
      router.refresh();
    } catch (e) {
      setError(userMessageFor(e));
      setBusy(false);
    }
  }

  return (
    <div className="inline-actions">
      {confirming ? (
        <>
          <button type="button" className="button button--danger button--small" disabled={busy} onClick={withdraw}>
            {busy ? 'Withdrawing…' : 'Yes, withdraw'}
          </button>
          <button type="button" className="button button--ghost button--small" disabled={busy} onClick={() => setConfirming(false)}>
            Keep request
          </button>
        </>
      ) : (
        <button type="button" className="button button--ghost button--small" onClick={() => setConfirming(true)}>Withdraw request</button>
      )}
      {error && <p role="alert" className="field-error">{error}</p>}
    </div>
  );
}
