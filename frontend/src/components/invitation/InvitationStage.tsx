'use client';

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { invitationDesign, type InvitationKind } from '@event-platform/shared';
import { lookOf, openingOf } from '@/lib/invitation-art';
import { Cover } from './Cover';

/** How long an invitation takes to open, in milliseconds (styles/invitation-covers.css). */
export const OPENING_MS = 3500;

/**
 * Presents an invitation: first what it arrives in, which the guest opens, then the invitation itself. The picture
 * on the card in the envelope is the one on the page, so the card can grow into the page. With reduced motion the
 * cover simply gives way.
 */
export function InvitationStage({ kind, design, title, guestName, children, onOpened }: {
  kind: InvitationKind;
  /** The first design of the kind when left out. */
  design?: string;
  title: string;
  /** Who the invitation is for; null on a link that is meant for everyone. */
  guestName: string | null;
  children: ReactNode;
  onOpened?: () => void;
}) {
  const [state, setState] = useState<'closed' | 'opening' | 'open'>('closed');
  const stage = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const { key } = invitationDesign(kind, design ?? null);
  const opening = openingOf(kind);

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

  /** Where the card in the envelope has to go, and how large it has to get, to become the picture on the page. */
  function open() {
    const whole = stage.current!;
    const envelope = whole.querySelector<HTMLElement>('.env');
    const small = whole.querySelector<HTMLElement>('.env__card');
    const large = whole.querySelector('.inv__plate')?.getBoundingClientRect();
    if (window.scrollY > 0) window.scrollTo(0, 0);
    if (envelope && small?.offsetWidth && large?.width) {
      const box = envelope.getBoundingClientRect();
      const set = (name: string, value: number, unit = '') => whole.style.setProperty(name, `${value.toFixed(3)}${unit}`);
      set('--grow', (large.width * (lookOf(key).framed ? 0.75 : 1)) / small.offsetWidth);
      set('--to-x', large.left + large.width / 2 - (box.left + small.offsetLeft + small.offsetWidth / 2), 'px');
      set('--to-y', large.top + large.height / 2 - (box.top + small.offsetTop + small.offsetHeight / 2), 'px');
    }
    setState('opening');
  }

  function lean(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== 'mouse') return;
    e.currentTarget.style.setProperty('--px', ((e.clientX / window.innerWidth) * 2 - 1).toFixed(2));
    e.currentTarget.style.setProperty('--py', ((e.clientY / window.innerHeight) * 2 - 1).toFixed(2));
  }
  function settle(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.style.removeProperty('--px');
    e.currentTarget.style.removeProperty('--py');
  }

  return (
    <div className="inv-stage" ref={stage} data-design={key} data-opening={opening} data-state={state} onPointerMove={lean} onPointerLeave={settle}>
      <div className="inv-stage__card" ref={card} tabIndex={-1} inert={state === 'closed'}>
        {children}
      </div>
      {state !== 'open' && (
        <button type="button" className="inv-cover" onClick={open} disabled={state === 'opening'}>
          <Cover design={key} title={title} opening={opening} />
          <span className="inv-cover__words">
            <span className="inv-cover__for">{guestName ? `For ${guestName}` : 'You are invited'}</span>
            <span className="inv-cover__open">Open the invitation</span>
          </span>
        </button>
      )}
    </div>
  );
}
