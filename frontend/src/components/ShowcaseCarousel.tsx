'use client';

import { MarketLink as Link } from '@/components/market/MarketLink';
import { useEffect, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent } from 'react';
import { startConveyor, type Conveyor } from '@/lib/conveyor';
import { useAutoplay } from '@/lib/use-autoplay';
import { Picture } from './Picture';

/** With fewer cards the loop would show a gap (or a card wrapping round), so the list is repeated. */
const MIN_CARDS = 5;
/** A press longer than this means "hold still", not "open this listing". */
const HOLD_MS = 300;
/** A press that moves further than this is a drag, not a click. */
const DRAG_PX = 6;
/** Letting go this long after the last movement means the cards were at rest. */
const AT_REST_MS = 80;

export interface ShowcaseItem {
  id: string;
  href: string;
  name: string;
  image: { url: string } | null;
  /** Shown at the top of the card. */
  country?: string;
  eyebrow: string;
  tagline: string;
  meta: string;
  cta: string;
}

/**
 * The venue marketplace's layered 3D carousel (VenueCarousel, MKT-02a) for any kind of listing: the
 * same conveyor, hold, hover, focus and drag behaviour and the same `.carousel` styles. VenueCarousel
 * itself is deliberately left untouched; keep the two in step (tests/unit/ShowcaseCarousel.test.tsx
 * runs the venue carousel's behaviour tests against this one).
 *
 * It glides through the listings without stopping. There are no
 * controls: it waits while a mouse is over it, while it is pressed and held, and while a card has
 * keyboard focus, then carries on from the same place. While pressed, the cards can be dragged either
 * way. Each card links to its listing; only a click or tap follows the link, never a hold or a drag.
 * With reduced motion it is a still row that can be scrolled (CSS).
 */
export function ShowcaseCarousel({ items, label }: { items: ShowcaseItem[]; label: string }) {
  const rootRef = useRef<HTMLElement | null>(null);
  const conveyor = useRef<Conveyor | null>(null);
  const focusedCard = useRef<number | undefined>(undefined);
  /** The current press; `x`, `at` and `speed` (card widths a second) describe its latest movement. */
  const press = useRef({ id: 0, downAt: 0, x: 0, at: 0, speed: 0, dragged: false, ignoreClick: false });
  /** Speed to carry on at after a hold or drag; undefined after a click, hover or focus. */
  const releaseSpeed = useRef<number | undefined>(undefined);
  /** After a hold or drag the cards move on even though the mouse is still over them. */
  const ignoreHover = useRef(false);
  const [held, setHeld] = useState<'mouse' | 'touch' | null>(null);
  const { playing: free, stopped: still, rootProps } = useAutoplay(rootRef);
  const playing = free && !held;

  const copies = items.length > 1 ? Math.ceil(MIN_CARDS / items.length) : 1;
  const cards = Array.from({ length: copies }, (_, copy) => items.map((item) => ({ item, copy }))).flat();
  const count = cards.length;

  useEffect(() => {
    const root = rootRef.current;
    if (!root || still || count < 2 || typeof root.animate !== 'function') return;
    const all = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
    const running = startConveyor(all('.carousel__slide'), all('.carousel__shade'));
    conveyor.current = running;
    return () => {
      running.destroy();
      conveyor.current = null;
    };
  }, [still, count]);

  useEffect(() => {
    if (playing) {
      conveyor.current?.play(releaseSpeed.current);
      releaseSpeed.current = undefined;
      return;
    }
    conveyor.current?.pause();
    // Come to rest on a whole card. A touch waits first, so a quick tap lands on the card it aimed at.
    const timer = setTimeout(() => {
      if (!press.current.dragged) conveyor.current?.settle(focusedCard.current);
    }, held === 'touch' ? HOLD_MS : 0);
    return () => clearTimeout(timer);
  }, [playing, held, still, count]);

  // Follow the pointer anywhere: it may leave the carousel before it is let go.
  const { onPointerLeave: endHover } = rootProps;
  const endHoverRef = useRef(endHover);
  useEffect(() => {
    endHoverRef.current = endHover;
  });
  useEffect(() => {
    if (!held) return;
    const p = press.current;
    const move = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== p.id) return;
      const now = performance.now();
      if (!p.dragged) {
        if (Math.abs(e.clientX - p.x) < DRAG_PX) return;
        p.dragged = true; // start from here, so the cards do not jump by the first few pixels
      } else {
        const width = rootRef.current?.querySelector<HTMLElement>('.carousel__slide')?.offsetWidth || 1;
        const widths = (p.x - e.clientX) / width;
        conveyor.current?.drag(widths);
        p.speed = 0.6 * ((widths * 1000) / Math.max(1, now - p.at)) + 0.4 * p.speed;
      }
      p.x = e.clientX;
      p.at = now;
    };
    const release = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== p.id) return;
      const now = performance.now();
      p.ignoreClick = p.dragged || now - p.downAt >= HOLD_MS;
      if (p.ignoreClick) {
        releaseSpeed.current = p.dragged && now - p.at < AT_REST_MS ? p.speed : 0;
        ignoreHover.current = held === 'mouse' && !!rootRef.current?.contains(e.target as Node);
        endHoverRef.current();
      }
      p.dragged = false;
      setHeld(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, [held]);

  if (count === 0) return null;

  function onPointerDown(e: PointerEvent) {
    if (e.button !== 0 || held) return; // a second finger does not take over
    const now = performance.now();
    press.current = { id: e.pointerId, downAt: now, x: e.clientX, at: now, speed: 0, dragged: false, ignoreClick: false };
    setHeld(e.pointerType === 'mouse' ? 'mouse' : 'touch');
  }
  function onClickCapture(e: MouseEvent) {
    // Letting go after a hold or a drag must not open the listing (detail 0 = Enter key, always allowed).
    if (press.current.ignoreClick && e.detail !== 0) {
      e.preventDefault();
      e.stopPropagation();
    }
    press.current.ignoreClick = false;
  }
  function onPointerOver(e: PointerEvent) {
    if (!ignoreHover.current) rootProps.onPointerOver(e);
  }
  function onPointerLeave() {
    ignoreHover.current = false;
    rootProps.onPointerLeave();
  }
  function onFocus(e: FocusEvent) {
    rootProps.onFocus(e);
    const target = e.target as HTMLElement;
    const slide = target.matches(':focus-visible') ? target.closest<HTMLElement>('.carousel__slide') : null;
    focusedCard.current = slide ? Number(slide.dataset.index) : undefined;
    if (slide && !playing) conveyor.current?.settle(focusedCard.current);
  }
  function onBlur(e: FocusEvent) {
    focusedCard.current = undefined;
    rootProps.onBlur(e);
  }

  return (
    <section ref={rootRef} className="carousel" role="region" aria-roledescription="carousel" aria-label={label}
      data-playing={playing} {...rootProps} onFocus={onFocus} onBlur={onBlur} onPointerOver={onPointerOver} onPointerLeave={onPointerLeave}
      onPointerDown={onPointerDown} onClickCapture={onClickCapture}
      onContextMenu={(e) => held === 'touch' && e.preventDefault()}>
      <ul className="carousel__stage" data-testid="carousel-stage">
        {cards.map(({ item: v, copy }, i) => {
          const offset = i > count / 2 ? i - count : i;
          return (
            <li key={`${v.id}-${copy}`} className="carousel__slide" data-index={i} data-offset={Math.abs(offset) > 2 ? 'hidden' : offset}
              aria-hidden={copy > 0 || undefined}>
              <Link prefetch={false} className="carousel__link" href={v.href} aria-label={`View ${v.name}`} draggable={false}
                tabIndex={copy > 0 ? -1 : undefined}>
                {v.image && (
                  <Picture src={v.image.url} alt="" draggable={false} sizes="(max-width: 768px) 86vw, 620px" className="carousel__image" />
                )}
                {v.country && <span className="carousel__country">{v.country}</span>}
                <div className="carousel__caption">
                  <p className="eyebrow eyebrow--light">{v.eyebrow}</p>
                  <h3 className="carousel__title">{v.name}</h3>
                  <p className="carousel__tagline">{v.tagline}</p>
                  <p className="carousel__meta">{v.meta}</p>
                  <span className="button button--light button--arrow">{v.cta}</span>
                </div>
                <span className="carousel__shade" aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
