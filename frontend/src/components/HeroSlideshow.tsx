'use client';

import { useRef, useState } from 'react';
import { useAutoplay } from '@/lib/use-autoplay';
import { AutoplayProgress, AutoplayToggle } from './AutoplayControls';
import { Picture } from './Picture';

export interface Slide {
  src: string;
  /** Shown in the corner credit, e.g. the venue name. */
  caption?: string;
}

/**
 * Decorative, full-bleed crossfading photo backdrop with a slow "Ken Burns" drift.
 * Images are presentational (alt=""), the play/pause control is not (WCAG 2.2.2).
 */
export function HeroSlideshow({ slides, label = 'background slideshow', priority = true, className = '', sizes = '100vw', controls = true }: {
  slides: Slide[];
  label?: string;
  priority?: boolean;
  className?: string;
  sizes?: string;
  /** false: photos only, without caption, progress line or pause button. */
  controls?: boolean;
}) {
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const autoplay = useAutoplay(rootRef, { pauseOnHover: false, pauseOnFocus: false });
  const n = slides.length;
  if (n === 0) return null;
  const current = slides[active]!;
  const progress = (
    <AutoplayProgress key={active} playing={autoplay.playing} onComplete={() => setActive((a) => (a + 1) % n)} className="slideshow__progress" />
  );

  return (
    <div ref={rootRef} className={`slideshow ${className}`.trim()} data-playing={autoplay.playing}>
      <div className="slideshow__frames" aria-hidden="true">
        {slides.map((s, i) => (
          <div key={s.src} className="slideshow__frame" data-active={i === active}>
            <Picture src={s.src} alt="" sizes={sizes} priority={priority && i === 0} className="slideshow__image" />
          </div>
        ))}
      </div>
      <div className="slideshow__veil" aria-hidden="true" />
      {/* The progress line also times the slides, so it stays, unseen, without controls. */}
      {n > 1 && !controls && <div className="visually-hidden" aria-hidden="true">{progress}</div>}
      {n > 1 && controls && (
        <div className="slideshow__controls">
          {current.caption && <p className="slideshow__caption" aria-hidden="true">{current.caption}</p>}
          {progress}
          <AutoplayToggle autoplay={autoplay} label={label} className="slideshow__toggle" />
        </div>
      )}
    </div>
  );
}
