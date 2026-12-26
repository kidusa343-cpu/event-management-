'use client';

import type { AnimationEvent } from 'react';
import { AUTOPLAY_TOGGLE_ATTR, type Autoplay } from '@/lib/use-autoplay';

/** Play/pause control required for anything that moves automatically (WCAG 2.2.2). */
export function AutoplayToggle({ autoplay, label, className = '' }: { autoplay: Autoplay; label: string; className?: string }) {
  const action = autoplay.stopped ? 'Play' : 'Pause';
  return (
    <button
      type="button"
      className={`autoplay__toggle ${className}`.trim()}
      aria-label={`${action} ${label}`}
      data-state={autoplay.stopped ? 'stopped' : 'running'}
      {...{ [AUTOPLAY_TOGGLE_ATTR]: '' }}
      onClick={autoplay.toggle}
    >
      <span className="autoplay__icon" aria-hidden="true" />
    </button>
  );
}

/**
 * Visual countdown to the next slide. Re-key it per slide (`key={active}`); it calls `onComplete`
 * when its CSS animation ends. While `playing` is false the animation is paused, not reset.
 */
export function AutoplayProgress({ playing, onComplete, className = '' }: { playing: boolean; onComplete: () => void; className?: string }) {
  function onAnimationEnd(e: AnimationEvent<HTMLSpanElement>) {
    if (e.target === e.currentTarget) onComplete();
  }
  return (
    <span className={`autoplay__track ${className}`.trim()} aria-hidden="true">
      <span className="autoplay__progress" data-playing={playing} data-testid="autoplay-progress" onAnimationEnd={onAnimationEnd} />
    </span>
  );
}
