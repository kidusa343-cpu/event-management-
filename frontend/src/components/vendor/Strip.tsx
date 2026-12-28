'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Looks after a row that scrolls sideways on small screens: it opens with the chosen item in the middle,
 * and `data-more` says on which side it goes on, so that edge can fade (see `[data-more]` in vendor.css).
 * Does nothing when everything fits. Returns what undoes it, as an effect wants.
 */
export function followStrip(strip: HTMLElement | null, item: HTMLElement | null | undefined): (() => void) | undefined {
  if (!strip) return undefined;
  if (item) strip.scrollLeft = item.offsetLeft - (strip.clientWidth - item.offsetWidth) / 2;
  const mark = () => {
    const before = strip.scrollLeft > 4;
    const after = strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 4;
    if (before || after) strip.dataset.more = before && after ? 'both' : before ? 'before' : 'after';
    else delete strip.dataset.more;
  };
  mark();
  strip.addEventListener('scroll', mark, { passive: true });
  window.addEventListener('resize', mark);
  return () => {
    strip.removeEventListener('scroll', mark);
    window.removeEventListener('resize', mark);
  };
}

/** A row of links that scrolls sideways on small screens and opens on the chosen one. */
export function Strip({ label, className, current, children }: { label: string; className: string; current: string; children: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => followStrip(nav.current, nav.current?.querySelector<HTMLElement>('[aria-current]')), [current]);
  return <nav ref={nav} aria-label={label} className={className}>{children}</nav>;
}
