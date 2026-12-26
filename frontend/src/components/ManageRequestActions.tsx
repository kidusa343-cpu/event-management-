'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { BookingRequestStatus } from '@event-platform/shared';
import { api, userMessageFor } from '@/lib/api-client';

type State = { kind: 'idle' } | { kind: 'declining' } | { kind: 'busy' } | { kind: 'accepted'; eventId: string | null } | { kind: 'declined' };

/** Venue-side confirmation. The server enforces permissions, state and overlap rules. */
export function ManageRequestActions({ orgId, requestId, status = 'PENDING' }: { orgId: string; requestId: string; status?: BookingRequestStatus }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setState({ kind: 'busy' });
    setError(null);
    try {
      const result = await api.acceptBookingRequest(orgId, requestId);
      setState({ kind: 'accepted', eventId: result.eventId });
      router.refresh();
    } catch (e) {
      setError(userMessageFor(e));
      setState({ kind: 'idle' });
    }
  }

  async function decline(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim();
    setState({ kind: 'busy' });
    setError(null);
    try {
      await api.declineBookingRequest(orgId, requestId, reason || undefined);
      setState({ kind: 'declined' });
      router.refresh();
    } catch (e) {
      setError(userMessageFor(e));
      setState({ kind: 'declining' });
    }
  }

  if (state.kind === 'accepted') {
    return (
      <p role="status" className="notice notice--success">
        Booking confirmed. The event workspace was created{state.eventId ? ' for the customer' : ''}.
      </p>
    );
  }
  if (state.kind === 'declined') return <p role="status" className="notice">Request declined.</p>;
  // Stays mounted across refreshes so the outcome message above survives; nothing to do once resolved.
  if (status !== 'PENDING') return null;

  return (
    <div className="inline-actions">
      {state.kind === 'declining' ? (
        <form onSubmit={decline} className="form form--inline" aria-label="Decline request">
          <div className="field">
            <label htmlFor={`decline-${requestId}`}>Reason (optional, shared with the customer)</label>
            <textarea id={`decline-${requestId}`} name="reason" rows={2} maxLength={500} />
          </div>
          <div className="inline-actions">
            <button type="submit" className="button button--danger button--small">Send decline</button>
            <button type="button" className="button button--ghost button--small" onClick={() => setState({ kind: 'idle' })}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          <button type="button" className="button button--primary button--small" disabled={state.kind === 'busy'} onClick={accept}>
            {state.kind === 'busy' ? 'Working…' : 'Confirm booking'}
          </button>
          <button type="button" className="button button--ghost button--small" disabled={state.kind === 'busy'} onClick={() => setState({ kind: 'declining' })}>
            Decline
          </button>
        </>
      )}
      {error && <p role="alert" className="field-error">{error}</p>}
    </div>
  );
}
