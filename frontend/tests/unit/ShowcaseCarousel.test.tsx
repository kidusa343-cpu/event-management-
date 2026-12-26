import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShowcaseCarousel, type ShowcaseItem } from '@/components/ShowcaseCarousel';
import { STEP_MS, STEP_WIDTH } from '@/lib/conveyor';


const items: ShowcaseItem[] = [1, 2, 3, 4, 5].map((i) => ({
  id: `v${i}`,
  href: `/vendors/vendor-${i}`,
  name: `Vendor ${i}`,
  image: { url: `/vendors/vendor-${i}/1.jpg` },
  eyebrow: 'Food & Catering · Addis Ababa',
  tagline: `Tagline ${i}`,
  meta: 'From ETB 35,000 per event',
  cta: 'View vendor',
}));
const region = () => screen.getByRole('region', { name: 'Featured vendors' });

/** jsdom has no Web Animations API: a minimal stand-in that records what each card's animation was told. */
class FakeAnimation {
  currentTime = 0;
  state = 'running';
  constructor(readonly target: Element, readonly frames: Keyframe[], readonly timing: KeyframeAnimationOptions) {}
  play = () => void (this.state = 'running');
  pause = () => void (this.state = 'paused');
  cancel = () => void (this.state = 'cancelled');
}
let animations: FakeAnimation[] = [];
const states = () => [...new Set(animations.map((a) => a.state))];

beforeEach(() => {
  animations = [];
  Element.prototype.animate = function (this: Element, frames: Keyframe[], timing: KeyframeAnimationOptions) {
    const a = new FakeAnimation(this, frames, timing);
    animations.push(a);
    return a as unknown as Animation;
  } as typeof Element.prototype.animate;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, 'animate');
});

describe('EXP-CAR ShowcaseCarousel (same 3D layered conveyor as the venue carousel)', () => {
  it('links every vendor and has no arrows, pause button, numbers or indicators', () => {
    render(<ShowcaseCarousel items={items} label="Featured vendors" />);
    expect(region()).toHaveAttribute('aria-roledescription', 'carousel');
    expect(screen.getAllByRole('link')).toHaveLength(5);
    expect(screen.getByRole('link', { name: 'View Vendor 1' })).toHaveAttribute('href', '/vendors/vendor-1');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/ of 5/)).toBeNull();
  });

  it('starts moving by itself, forever, each card one step behind the one before', () => {
    render(<ShowcaseCarousel items={items} label="Featured vendors" />);
    const cards = animations.filter((a) => a.target.matches('.carousel__slide'));
    expect(cards).toHaveLength(5);
    expect(cards.every((a) => a.timing.iterations === Infinity && a.timing.duration === 5 * STEP_MS)).toBe(true);
    expect(cards.slice(1).map((a, i) => cards[i]!.currentTime - a.currentTime)).toEqual([1000, 1000, 1000, 1000]);
    expect(states()).toEqual(['running']);
  });

  it('holds while the mouse is over it and resumes when the mouse leaves; touch is not hover', () => {
    render(<ShowcaseCarousel items={items} label="Featured vendors" />);
    fireEvent.pointerOver(region(), { pointerType: 'touch' });
    expect(states()).toEqual(['running']);
    fireEvent.pointerOver(region(), { pointerType: 'mouse' });
    expect(states()).toEqual(['paused']);
    fireEvent.pointerLeave(region(), { pointerType: 'mouse' });
    expect(states()).toEqual(['running']);
  });

  const card = (n: number) => screen.getByRole('link', { name: `View Vendor ${n}` });
  const down = (el: Element, init = {}) => fireEvent.pointerDown(el, { pointerType: 'touch', pointerId: 1, button: 0, clientX: 300, ...init });
  const move = (clientX: number, pointerId = 1) => fireEvent.pointerMove(window, { clientX, pointerId });
  const up = (pointerId = 1) => fireEvent.pointerUp(window, { pointerId });
  /** Where the loop is, in cards moved on from the start. */
  const position = () => {
    const first = animations[0]!;
    return (((first.currentTime - 2500) / STEP_MS) % 5 + 5) % 5;
  };
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  it.each(['pointerUp', 'pointerCancel'] as const)('holds while pressed and resumes on %s, wherever that happens', (type) => {
    vi.useFakeTimers();
    render(<ShowcaseCarousel items={items} label="Featured vendors" />);
    down(screen.getByTestId('carousel-stage'));
    expect(states()).toEqual(['paused']);
    expect(fireEvent.contextMenu(region())).toBe(false); // a long press must not open the link menu
    wait(900);
    fireEvent[type](window, { pointerId: 1 });
    expect(region()).toHaveAttribute('data-playing', 'true');
    wait(1000); // eases back up to speed
    expect(states()).toEqual(['running']);
  });

  it('follows the pointer while dragged: left goes forward, right goes back', () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1000);
    render(<ShowcaseCarousel items={items} label="Featured vendors" />);
    down(card(1));
    move(293); // past the threshold: the drag starts here, without a jump
    expect(position()).toBe(0);
    move(293 - STEP_WIDTH * 1000);
    expect(position()).toBeCloseTo(1);
    move(293 + STEP_WIDTH * 1000);
    expect(position()).toBeCloseTo(4); // one back from the first card is the last
    wait(1000); // still held: it neither carries on nor settles elsewhere
    expect(position()).toBeCloseTo(4);
    expect(states()).toEqual(['paused']);
  });

  it('carries on from where it was let go, easing from the speed of the drag', () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1000);
    render(<ShowcaseCarousel items={items} label="Featured vendors" />);
    down(card(1));
    move(290);
    wait(16);
    move(390); // a quick flick backwards
    const let_go = position();
    up();
    expect(position()).toBe(let_go);
    wait(100);
    expect(position()).toBeLessThan(let_go); // still gliding back…
    expect(let_go - position()).toBeLessThan(0.6);
    wait(700);
    expect(states()).toEqual(['running']); // …then on its way forward again
  });

  it('opens a vendor on a click or tap, but not after a hold or a drag', () => {
    vi.useFakeTimers();
    render(<ShowcaseCarousel items={items} label="Featured vendors" />);
    const opened = vi.fn((e: Event) => e.preventDefault());
    region().addEventListener('click', opened);
    const press = (ms: number, dx: number) => {
      down(card(1));
      wait(ms);
      if (dx) move(300 + dx);
      up();
      fireEvent.click(card(1), { detail: 1 });
    };
    press(900, 0);
    press(50, -80);
    press(50, 80);
    expect(opened).not.toHaveBeenCalled();
    press(80, 0);
    press(80, 3); // a shaky finger is still a tap
    expect(opened).toHaveBeenCalledTimes(2);
  });

  it('moves on after a mouse drag although the mouse is still over it; hover works again after leaving', () => {
    vi.useFakeTimers();
    render(<ShowcaseCarousel items={items} label="Featured vendors" />);
    const playing = () => region().getAttribute('data-playing');
    fireEvent.pointerOver(region(), { pointerType: 'mouse' });
    down(card(1), { pointerType: 'mouse' });
    move(200);
    fireEvent.pointerUp(card(1), { pointerId: 1 });
    expect(playing()).toBe('true');
    fireEvent.pointerOver(card(2), { pointerType: 'mouse' }); // a card passing under the mouse
    expect(playing()).toBe('true');
    fireEvent.pointerLeave(region(), { pointerType: 'mouse' });
    fireEvent.pointerOver(region(), { pointerType: 'mouse' });
    expect(playing()).toBe('false');
  });

  it('ignores a second finger and other mouse buttons', () => {
    render(<ShowcaseCarousel items={items} label="Featured vendors" />);
    down(card(1), { button: 2 });
    expect(states()).toEqual(['running']);
    down(card(1));
    down(card(2), { pointerId: 2 });
    move(100, 2);
    up(2);
    expect(position()).toBe(0);
    expect(region()).toHaveAttribute('data-playing', 'false');
  });

  it('holds for keyboard focus and brings that card to the centre', async () => {
    // jsdom only approximates :focus-visible; the real thing is covered in phase1.spec.ts (MKT-02a).
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) {
      return selector === ':focus-visible' ? this === document.activeElement : matches.call(this, selector);
    });
    render(<ShowcaseCarousel items={items} label="Featured vendors" />);
    act(() => screen.getByRole('link', { name: 'View Vendor 2' }).focus());
    expect(states()).toEqual(['paused']);
    const second = animations.find((a) => a.target.getAttribute('data-index') === '1')!;
    await waitFor(() => expect(second.currentTime % 5000).toBeCloseTo(2500));
    act(() => screen.getByRole('link', { name: 'View Vendor 2' }).blur());
    expect(states()).toEqual(['running']);
  });

  it('stops when scrolled out of view', () => {
    let callback: IntersectionObserverCallback = () => undefined;
    vi.stubGlobal('IntersectionObserver', vi.fn(function (this: unknown, cb: IntersectionObserverCallback) {
      callback = cb;
      return { observe: vi.fn(), disconnect: vi.fn(), unobserve: vi.fn(), takeRecords: vi.fn() };
    }));
    render(<ShowcaseCarousel items={items} label="Featured vendors" />);
    act(() => callback([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(states()).toEqual(['paused']);
    act(() => callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(states()).toEqual(['running']);
  });

  it('does not move at all for people who prefer reduced motion', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    render(<ShowcaseCarousel items={items} label="Featured vendors" />);
    expect(animations).toHaveLength(0);
  });

  it('repeats a short list to close the loop, without repeating it for assistive tech or the keyboard', () => {
    const { container, unmount } = render(<ShowcaseCarousel items={items.slice(0, 2)} label="Featured vendors" />);
    expect(container.querySelectorAll('.carousel__slide')).toHaveLength(6);
    expect(screen.getAllByRole('link')).toHaveLength(2);
    unmount();
    expect(states()).toEqual(['cancelled']);
  });

  it('shows a single vendor without moving, and nothing for an empty list', () => {
    const { container, rerender } = render(<ShowcaseCarousel items={items.slice(0, 1)} label="Featured vendors" />);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(animations).toHaveLength(0);
    rerender(<ShowcaseCarousel items={[]} label="Featured vendors" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows each item’s photo, wording and call to action on the card', () => {
    render(<ShowcaseCarousel items={items} label="Featured vendors" />);
    const first = screen.getByRole('link', { name: 'View Vendor 1' });
    expect(first).toHaveTextContent('Food & Catering · Addis Ababa');
    expect(first).toHaveTextContent('Tagline 1');
    expect(first).toHaveTextContent('From ETB 35,000 per event');
    expect(first).toHaveTextContent('View vendor');
    expect(first.querySelector('img')).toHaveAttribute('src', expect.stringContaining('%2Fvendors%2Fvendor-1%2F1.jpg'));
  });
});
