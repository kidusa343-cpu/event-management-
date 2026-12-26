'use client';

import { useEffect, useState, useSyncExternalStore, type FocusEvent, type PointerEvent, type RefObject } from 'react';

/*
 * Shared policy for everything that moves on its own (carousel, slideshows, gallery).
 * WCAG 2.2.2 (Pause, Stop, Hide) and the WAI-ARIA APG carousel pattern:
 *  - a visible pause/play control is always rendered by the component;
 *  - movement pauses while the pointer hovers it or keyboard focus is inside it (so nothing moves
 *    under the user's hands), while it is scrolled off-screen and while the tab is hidden;
 *  - people who ask for reduced motion start paused (they can still press play).
 * Timing itself is CSS-driven: components render an `.autoplay__progress` bar keyed by the active
 * slide and advance on its `animationend`, so the visible progress and the actual advance never drift.
 */

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onChange: () => void) {
  const mq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(REDUCED_MOTION) : null;
  mq?.addEventListener?.('change', onChange);
  return () => mq?.removeEventListener?.('change', onChange);
}
const reducedMotionSnapshot = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(REDUCED_MOTION).matches : false);

function subscribeVisibility(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}
const hiddenSnapshot = () => document.visibilityState === 'hidden';

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, reducedMotionSnapshot, () => false);
}

export interface AutoplayOptions {
  /** Pause while a mouse pointer is over the component (default true). */
  pauseOnHover?: boolean;
  /** Pause while keyboard focus is inside the component, except on the play/pause control (default true). */
  pauseOnFocus?: boolean;
}

export interface Autoplay {
  /** True when the component should be advancing right now. */
  playing: boolean;
  /** True when the user (or a reduced-motion preference) has stopped autoplay. */
  stopped: boolean;
  toggle: () => void;
  /** Spread onto the component's root element. */
  rootProps: {
    onPointerOver: (e: PointerEvent) => void;
    onPointerLeave: () => void;
    onFocus: (e: FocusEvent) => void;
    onBlur: (e: FocusEvent) => void;
  };
}

export const AUTOPLAY_TOGGLE_ATTR = 'data-autoplay-toggle';

export function useAutoplay(rootRef: RefObject<HTMLElement | null>, { pauseOnHover = true, pauseOnFocus = true }: AutoplayOptions = {}): Autoplay {
  const reducedMotion = usePrefersReducedMotion();
  const tabHidden = useSyncExternalStore(subscribeVisibility, hiddenSnapshot, () => false);
  const [choice, setChoice] = useState<'play' | 'stop' | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [offscreen, setOffscreen] = useState(false);

  useEffect(() => {
    const node = rootRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => setOffscreen(!entries.some((e) => e.isIntersecting)), { threshold: 0.15 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [rootRef]);

  const stopped = choice === null ? reducedMotion : choice === 'stop';
  const playing = !stopped && !tabHidden && !offscreen && !(pauseOnHover && hovered) && !(pauseOnFocus && focused);

  return {
    playing,
    stopped,
    toggle: () => setChoice(stopped ? 'play' : 'stop'),
    rootProps: {
      onPointerOver: (e) => {
        // Hovering the play/pause control does not count, so pressing "Play" takes effect at once.
        if (e.pointerType === 'mouse') setHovered(!(e.target as HTMLElement).closest?.(`[${AUTOPLAY_TOGGLE_ATTR}]`));
      },
      onPointerLeave: () => setHovered(false),
      onFocus: (e) => {
        // Keyboard focus only: a clicked or tapped arrow keeps focus, which must not stop the movement for good.
        // Focus on the play/pause control itself must not pause, or "Play" could never take effect.
        const target = e.target as HTMLElement;
        setFocused(target.matches(':focus-visible') && !target.closest(`[${AUTOPLAY_TOGGLE_ATTR}]`));
      },
      onBlur: (e) => {
        const next = e.relatedTarget as Node | null;
        if (!next || !rootRef.current?.contains(next)) setFocused(false);
      },
    },
  };
}
