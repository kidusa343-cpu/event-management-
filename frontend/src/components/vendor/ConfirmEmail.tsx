'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, userMessageFor } from '@/lib/api-client';

/** A business can only be created with a confirmed address, so that customers' bookings reach someone. */
export function ConfirmEmail({ email }: { email: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function resend() {
    setBusy(true);
    try {
      await api.resendVerification();
      setNote({ ok: true, text: 'We sent the link again.' });
    } catch (error) {
      setNote({ ok: false, text: userMessageFor(error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="form">
      <p>We sent a link to <strong>{email}</strong>. Open it to confirm your address, then come back here to name your business.</p>
      <button type="button" className="button button--primary button--block" onClick={() => router.refresh()}>I have confirmed it</button>
      <button type="button" className="button button--ghost button--block" onClick={() => void resend()} disabled={busy}>{busy ? 'Sending…' : 'Send the link again'}</button>
      {note && <p role={note.ok ? 'status' : 'alert'} className={`notice notice--${note.ok ? 'success' : 'error'}`}>{note.text}</p>}
    </div>
  );
}
