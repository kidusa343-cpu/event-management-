'use client';

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { InvitationKind } from '@event-platform/shared';
import { CoverObject } from './Cover';

/** How long the cover takes to open, in milliseconds (styles/invitation-covers.css). */
export const OPENING_MS = 2300;

/**
 * Presents an invitation: first its cover, which the guest opens, then the card, which leans towards the
 * pointer. With reduced motion the cover simply gives way to the card.
 */
export function InvitationStage({ kind, title, guestName, children, onOpened }: {
  kind: InvitationKind;
  title: string;
  /** Who the invitation is for; null on a link that is meant for everyone. */
  guestName: string | null;
  children: ReactNode;
  onOpened?: () => void;
}) {
  const [state, setState] = useState<'closed' | 'opening' | 'open'>('closed');
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state !== 'opening') return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => {
      setState('open');
      onOpened?.();
    }, calm ? 0 : OPENING_MS);
    return () => clearTimeout(timer);
  }, [state, onOpened]);

  // The button that had the focus is gone: reading continues at the invitation.
  useEffect(() => {
    if (state === 'open') card.current?.focus({ preventScroll: true });
  }, [state]);

  function lean(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== 'mouse') return;
    const box = e.currentTarget.getBoundingClientRect();
    const middle = Math.min(box.height, window.innerHeight) / 2;
    e.currentTarget.style.setProperty('--px', (((e.clientX - box.left) / box.width) * 2 - 1).toFixed(2));
    e.currentTarget.style.setProperty('--py', Math.max(-1, Math.min(1, (e.clientY - Math.max(0, box.top)) / middle - 1)).toFixed(2));
  }
  function settle(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.style.removeProperty('--px');
    e.currentTarget.style.removeProperty('--py');
  }

  return (
    <div className="inv-stage" data-kind={kind} data-state={state}>
      <div className="inv-stage__card" ref={card} tabIndex={-1} inert={state === 'closed'} onPointerMove={lean} onPointerLeave={settle}>
        {children}
      </div>
      {state !== 'open' && (
        <button type="button" className="inv-cover" onClick={() => setState('opening')} disabled={state === 'opening'}>
          <CoverObject kind={kind} title={title} />
          <span className="inv-cover__words">
            <span className="inv-cover__for">{guestName ? `For ${guestName}` : 'You are invited'}</span>
            <span className="inv-cover__open">Open the invitation</span>
          </span>
        </button>
      )}
    </div>
  );
}
