'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * A task that takes the whole screen: the browser's own modal dialog, so the page behind it is out of reach
 * and the focus returns to the button that opened it. Mounted means open. The page behind stays where it is
 * (`html:has(.fd[open])` in styles/invitation-editor.css).
 */
export function FullDialog({ label, className = '', onClose, children }: { label: string; className?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`fd ${className}`}
      aria-label={label}
      // Escape asks the same question as the Close button.
      onCancel={(e) => {
        if (e.target !== ref.current) return; // a file picker inside was cancelled
        e.preventDefault();
        onClose();
      }}
    >
      {children}
    </dialog>
  );
}
