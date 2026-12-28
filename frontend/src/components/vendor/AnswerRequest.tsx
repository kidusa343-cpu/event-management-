'use client';

import { useState } from 'react';
import { api } from '@/lib/api-client';
import { useBusiness, useSave } from './BusinessContext';
import { ConfirmDialog } from './ConfirmDialog';
import { TextArea } from './fields';

/** The vendor's answer to a request for their own hours. The customer is told either way; a request whose time has passed can only be declined. */
export function AnswerRequest({ requestId, customer, canAccept }: { requestId: string; customer: string; canAccept: boolean }) {
  const { orgId } = useBusiness();
  const { save, busy } = useSave();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');

  const accept = () => save(() => api.acceptBookingRequest(orgId, requestId), { ok: `Booking confirmed. ${customer} was told.` });
  async function decline() {
    const result = await save(() => api.declineBookingRequest(orgId, requestId, reason.trim() || undefined), { ok: `Request declined. ${customer} was told.` });
    if (result) setDeclining(false);
  }

  return (
    <>
      <p className="field-hint">{canAccept ? `Confirming books these hours for ${customer} at the price shown here.` : 'The requested time has passed, so it can only be declined.'}</p>
      <div className="inline-actions">
        {canAccept && <button type="button" className="button button--primary" disabled={busy} onClick={() => void accept()}>{busy && !declining ? 'One moment…' : 'Confirm booking'}</button>}
        <button type="button" className="button button--ghost" disabled={busy} onClick={() => setDeclining(true)}>Decline</button>
      </div>
      <ConfirmDialog open={declining} title="Decline this request?" confirm="Decline request" busy={busy} onConfirm={() => void decline()} onClose={() => setDeclining(false)}>
        <p>{customer} is told at once, and the hours stay open for others.</p>
        <TextArea label="A few words for the customer" hint="Optional. They will read this." value={reason} maxLength={500} rows={3} onChange={setReason} />
      </ConfirmDialog>
    </>
  );
}
