'use client';

import { useId, type ReactNode } from 'react';
import { usePopover } from './use-popover';

/** The less frequent actions of a card, behind one "More" button. Choosing one closes it. */
export function Menu({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const { open, root, toggle, close, onToggle } = usePopover<HTMLDivElement>();
  return (
    <div ref={root} className="vd-menu" data-open={open || undefined}>
      <button ref={toggle} type="button" className="vd-menu__toggle" aria-label={label} aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
      </button>
      <div id={id} className="vd-menu__panel" hidden={!open} onClick={close}>{children}</div>
    </div>
  );
}
