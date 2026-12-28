'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

/**
 * A question before something that is hard to undo. The browser's own modal dialog: it keeps the
 * focus inside, closes on Escape and gives the focus back to the button that opened it.
 */
export function ConfirmDialog({ open, title, children, confirm, cancel = 'Keep it', danger = true, busy = false, disabled = false, onConfirm, onClose }: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  busy?: boolean;
  disabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} className="vd-dialog" aria-labelledby={`${id}-title`} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && (
        <form
          className="vd-dialog__body"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && !disabled) onConfirm();
          }}
        >
          <h2 id={`${id}-title`}>{title}</h2>
          <div className="vd-dialog__text">{children}</div>
          <div className="vd-dialog__actions">
            <button type="button" className="button button--ghost" onClick={onClose}>{cancel}</button>
            <button type="submit" className={`button ${danger ? 'button--danger' : 'button--primary'}`} disabled={busy || disabled}>{busy ? 'One moment…' : confirm}</button>
          </div>
        </form>
      )}
    </dialog>
  );
}
