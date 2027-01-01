import type { ReactNode } from 'react';

/**
 * Shared pieces of the invitation drawings. Everything is drawn: no photographs, no faces.
 *
 * - No `style` attributes: the production CSP refuses them. Movement comes from the `ia-…` classes in
 *   styles/invitation.css, `w1`…`w9` start an animation at a different point of its cycle.
 * - Positions that look random come from `scatter`, which gives the same numbers on the server and in every
 *   browser, rounded so that the markup is identical.
 */

export interface ArtProps {
  /** Unique within the page: prefixes gradient and clip-path ids, because several cards can be shown at once. */
  uid: string;
  /** The event's title, for the designs that draw its initials. */
  title: string;
}

export const round = (n: number) => Math.round(n * 10) / 10;

/** A repeatable sequence of numbers between 0 and 1 (mulberry32). */
export function scatter(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const between = (next: () => number, min: number, max: number) => round(min + next() * (max - min));
export const pick = <T,>(next: () => number, from: readonly T[]): T => from[Math.floor(next() * from.length)]!;
export const wait = (i: number) => `w${(i % 9) + 1}`;
export const times = <T,>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));
/** A point on a circle; 0° is at three o'clock, clockwise. */
export const polar = (cx: number, cy: number, r: number, degrees: number): [number, number] => {
  const a = (degrees * Math.PI) / 180;
  return [round(cx + r * Math.cos(a)), round(cy + r * Math.sin(a))];
};

/** The drawing surface. Decorative: what matters is in the text beside it. */
export function Sheet({ box, children, slice = false, className }: { box: string; children: ReactNode; slice?: boolean; className?: string }) {
  return (
    <svg viewBox={box} className={className} preserveAspectRatio={slice ? 'xMidYMax slice' : 'xMidYMid meet'} aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

/** A garden rose seen from the front: five outer petals around a folded heart. */
export function Rose({ x, y, r, tone }: { x: number; y: number; r: number; tone: readonly [string, string, string] }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${round(r) / 10}) rotate(${round((x * 7 + y * 3) % 72)})`}>
      {times(5, (i) => (
        <path key={i} d="M0 -1C-7 -3-7.5 -11 0 -11.5C7.5 -11 7 -3 0 -1Z" fill={i % 2 ? tone[0] : tone[1]} transform={`rotate(${i * 72})`} />
      ))}
      <circle r="5.6" fill={tone[1]} />
      <path d="M-4.6 -1.4A4.8 4.8 0 0 1 3.8 -3A3.6 3.6 0 0 1 2.6 3.2A2.7 2.7 0 0 1 -1.8 1.4A1.7 1.7 0 0 1 1 -.9" fill="none" stroke={tone[2]} strokeWidth="1.1" strokeLinecap="round" />
      <path d="M-5.2 2A5.6 5.6 0 0 0 4.6 3.4" fill="none" stroke={tone[2]} strokeWidth=".8" strokeLinecap="round" opacity=".6" />
    </g>
  );
}

export function Leaf({ x, y, length, turn, fill }: { x: number; y: number; length: number; turn: number; fill: string }) {
  return <path d="M0 0C3 -4 3.4 -8 0 -12C-3.4 -8-3 -4 0 0Z" fill={fill} transform={`translate(${x} ${y}) rotate(${round(turn)}) scale(${round(length) / 12})`} />;
}

/** A four-pointed glint. */
export function Glint({ x, y, r, fill = '#fff', className }: { x: number; y: number; r: number; fill?: string; className?: string }) {
  const s = round(r * 0.16);
  return (
    <g transform={`translate(${x} ${y})`}>
      <path className={className} d={`M0 ${-r}L${s} ${-s}L${r} 0L${s} ${s}L0 ${r}L${-s} ${s}L${-r} 0L${-s} ${-s}Z`} fill={fill} />
    </g>
  );
}

/** A candle flame standing on (x, y). */
export function Flame({ x, y, size, className }: { x: number; y: number; size: number; className?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size / 10})`}>
      <g className={`ia-flicker ${className ?? ''}`}>
        <path d="M0 0C-4 -1-4.4 -5.4 0 -12C4.4 -5.4 4 -1 0 0Z" fill="#ffb02e" />
        <path d="M0 -.4C-2 -1-2.2 -3.6 0 -7C2.2 -3.6 2 -1 0 -.4Z" fill="#fff3c9" />
      </g>
    </g>
  );
}

/** The initials a title stands for: "Selam & Dawit’s wedding" → S and D; otherwise its first letter. */
export function initialsOf(title: string): [string, string | null] {
  const first = (s: string | undefined) => [...(s?.trim().match(/[\p{L}\p{N}]/u)?.[0] ?? '')][0]?.toUpperCase() ?? null;
  const [a, b] = title.split(/\s*(?:&|\+|\band\b|እና)\s*/iu);
  return [first(a) ?? '♥', first(b)];
}
