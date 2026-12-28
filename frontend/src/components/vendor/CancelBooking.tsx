'use client';

import { useState } from 'react';
import { supplierCancelSchema } from '@event-platform/shared';
import { businessApi } from '@/lib/business-api';
import { useBusiness, useSave } from './BusinessContext';
import { ConfirmDialog } from './ConfirmDialog';
import { TextArea } from './fields';

/** The business cancels a booking that has not started. The customer is told why, so a reason is required. */
export function CancelBooking({ source, id, what, customer }: { source: 'VENUE' | 'VENDOR'; id: string; what: string; customer: string }) {
  const { orgId } = useBusiness();
  const { save, busy } = useSave();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();

  async function cancel() {
    const checked = supplierCancelSchema.safeParse({ reason });
    if (!checked.success) return setError(checked.error.issues[0]!.message);
    setError(undefined);
    const result = await save(() => businessApi.cancelBooking(orgId, source, id, checked.data.reason), { ok: `The booking was cancelled and ${customer} was told.` });
    if (result) setOpen(false);
  }

  return (
    <>
      <p className="field-hint">If you cannot keep this booking, cancel it here. {customer} is told at once and the date is free again.</p>
      <button type="button" className="button button--danger button--small" onClick={() => setOpen(true)}>Cancel this booking</button>
      <ConfirmDialog open={open} title={`Cancel ${what}?`} confirm="Cancel booking" cancel="Keep booking" busy={busy} onConfirm={() => void cancel()} onClose={() => setOpen(false)}>
        <p>This cannot be undone. {customer} will read your message.</p>
        <TextArea label="Tell the customer why" value={reason} maxLength={500} rows={3} error={error} onChange={setReason} />
      </ConfirmDialog>
    </>
  );
}
