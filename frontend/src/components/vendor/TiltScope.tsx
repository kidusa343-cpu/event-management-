'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** Most a card leans towards the pointer, in degrees: enough for depth, never enough to blur its text. */
const LEAN = 6;
const VARS = ['--rx', '--ry', '--gx', '--gy'] as const;

/**
 * Gives every `[data-tilt]` card inside it a sense of depth: the card leans towards the mouse and its
 * light follows. One listener serves the whole page, so cards stay plain server-rendered markup.
 * Touch screens and people who prefer less motion get still cards.
 */
export function TiltScope({ children }: { children: ReactNode }) {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || typeof window.matchMedia !== 'function') return;
    const mouse = window.matchMedia('(hover: hover) and (pointer: fine)');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    let card: HTMLElement | null = null;
    let frame = 0;

    const rest = () => {
      cancelAnimationFrame(frame);
      if (card) for (const v of VARS) card.style.removeProperty(v);
      card = null;
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !mouse.matches || calm.matches) return;
      const over = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tilt]') : null;
      if (over !== card) {
        rest();
        card = over;
      }
      if (!card) return;
      const target = card;
      const { clientX, clientY } = e;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = target.getBoundingClientRect(); // the still frame around the card, not the leaning card
        const x = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
        const y = Math.min(1, Math.max(0, (clientY - r.top) / r.height));
        target.style.setProperty('--rx', `${((0.5 - y) * LEAN).toFixed(2)}deg`);
        target.style.setProperty('--ry', `${((x - 0.5) * LEAN).toFixed(2)}deg`);
        target.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
        target.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
      });
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', rest);
    return () => {
      rest();
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', rest);
    };
  }, []);

  return <main id="main" ref={root} className="vd-main">{children}</main>;
}
