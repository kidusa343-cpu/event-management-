/** Time for the featured carousel to move on by one card. */
export const STEP_MS = 1000;
/** Cards fade out completely at this distance from the centre, so wrapping round is never visible. */
const FADE_END = 2.5;
const FADE_START = 1.5;
const SAMPLES_PER_CARD = 8;

/** Shape of the sideways curve: how far out the cards spread, and how soon they bunch up. */
const SPREAD = 1.06;
const CURVE = 1.55;
/** How far the centre card travels per step, in card widths: makes a dragged card stay under the pointer. */
export const STEP_WIDTH = SPREAD / CURVE;
/** After a drag the cards go from the speed they were let go at to normal speed over this time. */
const EASE_BACK_MS = 700;
const MAX_RELEASE_SPEED = 5;

const round = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Where a card sits when it is `offset` cards right (+) or left (−) of the centre. Every term is a
 * smooth curve, so a card never changes speed or angle abruptly along its path.
 */
export function pose(offset: number): { transform: string; opacity: number; shade: number } {
  const side = Math.tanh(offset / CURVE);
  const depth = Math.sqrt(offset * offset + 0.15) - Math.sqrt(0.15);
  const distance = Math.abs(offset);
  return {
    transform: `translate3d(${round(side * SPREAD * 100)}%, 0, ${round(depth * -320)}px) rotateY(${round(Math.tanh(offset * 1.1) * -32)}deg)`,
    opacity: round(Math.min(1, Math.max(0, (FADE_END - distance) / (FADE_END - FADE_START)))),
    shade: round(0.55 * Math.tanh(depth)),
  };
}

/** One full lap, entering at the right-hand end of the ring and leaving at the left. */
export function lapKeyframes(count: number): { card: Keyframe[]; shade: Keyframe[] } {
  const steps = count * SAMPLES_PER_CARD;
  const poses = Array.from({ length: steps + 1 }, (_, i) => pose(count / 2 - i / SAMPLES_PER_CARD));
  return {
    card: poses.map(({ transform, opacity }) => ({ transform, opacity })),
    shade: poses.map(({ shade }) => ({ opacity: shade })),
  };
}

export interface Conveyor {
  /** Carry on. With a speed (in card widths a second, + is forward) ease from that to the normal pace. */
  play(from?: number): void;
  /** Stop where it is. */
  pause(): void;
  /** Glide to the nearest moment when a card (any card, or the given one) is in the centre. Only while paused. */
  settle(index?: number): void;
  /** Move by hand, by this many card widths: + is forward. Only while paused. */
  drag(widths: number): void;
  destroy(): void;
}

/**
 * Runs the cards round an endless loop with the Web Animations API. All cards share one path, each
 * one step behind the next; only transform and opacity change, so the browser's compositor does the
 * work and there is no per-frame script, no reset between laps and no style attribute (CSP).
 */
export function startConveyor(cards: HTMLElement[], shades: HTMLElement[]): Conveyor {
  const count = cards.length;
  const lap = count * STEP_MS;
  const frames = lapKeyframes(count);
  const timing: KeyframeAnimationOptions = { duration: lap, iterations: Infinity, easing: 'linear' };
  const tracks = cards.map((card, i) => ({
    lead: (count * 1.5 - i) * STEP_MS,
    animations: [card.animate(frames.card, timing), shades[i]!.animate(frames.shade, timing)],
  }));
  const first = tracks[0]!;
  let frame = 0;

  const time = () => Number(first.animations[0]!.currentTime ?? first.lead) - first.lead;
  const seek = (t: number) => {
    const positive = ((t % lap) + lap) % lap;
    for (const track of tracks) for (const a of track.animations) a.currentTime = track.lead + positive;
  };
  const each = (fn: (a: Animation) => void) => tracks.forEach((track) => track.animations.forEach(fn));
  seek(0);

  return {
    play(from) {
      cancelAnimationFrame(frame);
      if (from === undefined) {
        each((a) => a.play());
        return;
      }
      const normal = (STEP_WIDTH * 1000) / STEP_MS;
      const speed = Math.max(-MAX_RELEASE_SPEED, Math.min(MAX_RELEASE_SPEED, from / normal));
      let begun: number | undefined;
      let last = 0;
      const tick = (now: number) => {
        begun ??= last = now;
        const p = Math.min(1, (now - begun) / EASE_BACK_MS);
        seek(time() + (now - last) * (1 + (speed - 1) * (1 - p) ** 2));
        last = now;
        if (p < 1) frame = requestAnimationFrame(tick);
        else each((a) => a.play());
      };
      frame = requestAnimationFrame(tick);
    },
    pause() {
      cancelAnimationFrame(frame);
      const t = time();
      each((a) => a.pause());
      seek(t);
    },
    settle(index) {
      cancelAnimationFrame(frame);
      const from = time();
      let to = Math.round(from / STEP_MS) * STEP_MS;
      if (index !== undefined) to = index * STEP_MS + Math.round((from - index * STEP_MS) / lap) * lap;
      let begun: number | undefined;
      const tick = (now: number) => {
        begun ??= now;
        const p = Math.min(1, (now - begun) / 320);
        seek(from + (to - from) * (1 - (1 - p) ** 3));
        if (p < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    },
    drag(widths) {
      cancelAnimationFrame(frame);
      seek(time() + (widths / STEP_WIDTH) * STEP_MS);
    },
    destroy() {
      cancelAnimationFrame(frame);
      each((a) => a.cancel());
    },
  };
}
