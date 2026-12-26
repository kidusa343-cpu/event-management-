import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeroSlideshow } from '@/components/HeroSlideshow';
import { optimizedImageUrl, Picture, PICTURE_WIDTHS } from '@/components/Picture';
import { NavLink, SiteNav } from '@/components/SiteNav';
import { VenueGallery } from '@/components/VenueGallery';

const nav = vi.hoisted(() => ({ pathname: '/venues' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }));

const progress = (root: HTMLElement = document.body) => within(root).getByTestId('autoplay-progress');

function stubReducedMotion(matches: boolean) {
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
    matches: query.includes('reduce') ? matches : false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
}

afterEach(() => vi.unstubAllGlobals());

describe('Hero slideshow', () => {
  const slides = [1, 2, 3].map((i) => ({ src: `/venues/x/${i}.jpg`, caption: `Venue ${i}` }));

  it('ignores animationend events bubbling from other animations', () => {
    const { container } = render(<HeroSlideshow slides={slides} />);
    const inner = document.createElement('span');
    progress().appendChild(inner);
    fireEvent.animationEnd(inner);
    expect(container.querySelector('.slideshow__frame')).toHaveAttribute('data-active', 'true');
  });

  it('starts paused for people who prefer reduced motion, but can still be started', async () => {
    stubReducedMotion(true);
    render(<HeroSlideshow slides={slides} label="background slideshow" />);
    expect(progress()).toHaveAttribute('data-playing', 'false');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Play background slideshow' }));
    expect(progress()).toHaveAttribute('data-playing', 'true');
  });

  it('crossfades through decorative photos and offers a pause control', async () => {
    const { container } = render(<HeroSlideshow slides={slides} label="background slideshow" />);
    expect(screen.queryByRole('img')).toBeNull(); // decorative
    const frames = () => [...container.querySelectorAll('.slideshow__frame')].map((f) => f.getAttribute('data-active'));
    expect(frames()).toEqual(['true', 'false', 'false']);
    fireEvent.animationEnd(progress());
    expect(frames()).toEqual(['false', 'true', 'false']);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Pause background slideshow' }));
    expect(progress()).toHaveAttribute('data-playing', 'false');
  });

  it('can run as photos only: no caption, progress line or button to see, and still moving', () => {
    const { container } = render(<HeroSlideshow slides={slides} controls={false} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText('Venue 1')).toBeNull();
    expect(progress().closest('.visually-hidden')).not.toBeNull();
    fireEvent.animationEnd(progress());
    expect([...container.querySelectorAll('.slideshow__frame')].map((f) => f.getAttribute('data-active'))).toEqual(['false', 'true', 'false']);
  });

  it('renders a single photo without controls, and nothing without photos', () => {
    const { rerender, container } = render(<HeroSlideshow slides={slides.slice(0, 1)} />);
    expect(screen.queryByRole('button')).toBeNull();
    rerender(<HeroSlideshow slides={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('Venue gallery autoplay', () => {
  const images = [1, 2, 3].map((i) => ({ url: `/venues/x/${i}.jpg`, alt: `Photo ${i}`, credit: null }));

  it('advances photos automatically and exposes only the current photo', () => {
    render(<VenueGallery images={images} name="Hall" />);
    expect(screen.getAllByRole('img')).toHaveLength(1);
    fireEvent.animationEnd(progress());
    expect(screen.getByRole('img', { name: 'Photo 2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Show photo 2 of 3/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'Pause photo slideshow' })).toBeInTheDocument();
  });
});

describe('SEC-CSP Picture (optimised image without style attributes)', () => {
  it('builds a srcset through the Next image optimiser and never renders a style attribute', () => {
    render(<Picture src="/venues/a b/1.jpg" alt="Hall" sizes="50vw" priority className="x" />);
    const img = screen.getByRole('img', { name: 'Hall' });
    expect(img).not.toHaveAttribute('style');
    expect(img).toHaveAttribute('src', optimizedImageUrl('/venues/a b/1.jpg', 1080));
    expect(img.getAttribute('src')).toBe('/_next/image?url=%2Fvenues%2Fa%20b%2F1.jpg&w=1080&q=75');
    expect(img.getAttribute('srcset')!.split(', ')).toHaveLength(PICTURE_WIDTHS.length);
    expect(img).toHaveAttribute('loading', 'eager');
    expect(img).toHaveAttribute('fetchpriority', 'high');
    expect(img).toHaveClass('picture', 'x');
  });

  it('lazy-loads below-the-fold images', () => {
    render(<Picture src="/venues/x/1.jpg" alt="" sizes="100vw" />);
    const img = document.querySelector('img')!;
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('fetchpriority', 'auto');
  });
});

describe('Responsive navigation', () => {
  it('the Menu button discloses the panel and closes it after a link is followed', async () => {
    const user = userEvent.setup();
    const { container } = render(<SiteNav><nav aria-label="Main"><a href="#x">Venues</a></nav></SiteNav>);
    const toggle = screen.getByRole('button', { name: 'Menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-controls', 'site-nav-panel');
    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'Close' })).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelector('.site-nav')).toHaveAttribute('data-open', 'true');
    await user.click(screen.getByRole('link', { name: 'Venues' }));
    expect(container.querySelector('.site-nav')).toHaveAttribute('data-open', 'false');
  });

  it('closes on Escape and returns focus to the Menu button', async () => {
    const user = userEvent.setup();
    const { container } = render(<SiteNav><nav aria-label="Main"><a href="#x">Venues</a></nav></SiteNav>);
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    await user.keyboard('{Escape}');
    expect(container.querySelector('.site-nav')).toHaveAttribute('data-open', 'false');
    expect(screen.getByRole('button', { name: 'Menu' })).toHaveFocus();
  });

  it('closes on a click outside the menu, but not on a click inside it', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <>
        <p>Outside</p>
        <SiteNav><nav aria-label="Main"><span>Inside</span></nav></SiteNav>
      </>,
    );
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    await user.click(screen.getByText('Inside'));
    expect(container.querySelector('.site-nav')).toHaveAttribute('data-open', 'true');
    await user.click(screen.getByText('Outside'));
    expect(container.querySelector('.site-nav')).toHaveAttribute('data-open', 'false');
  });

  it('closes when the route changes while it is open', async () => {
    const user = userEvent.setup();
    const view = render(<SiteNav><nav aria-label="Main" /></SiteNav>);
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    nav.pathname = '/planning';
    view.rerender(<SiteNav><nav aria-label="Main" /></SiteNav>);
    expect(view.container.querySelector('.site-nav')).toHaveAttribute('data-open', 'false');
    nav.pathname = '/venues';
  });

  it('NavLink marks the current section (including nested pages) with aria-current', () => {
    nav.pathname = '/venues/grand-aurelia';
    render(<><NavLink href="/venues">Venues</NavLink><NavLink href="/planning">Planning</NavLink></>);
    expect(screen.getByRole('link', { name: 'Venues' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Planning' })).not.toHaveAttribute('aria-current');
    nav.pathname = '/venues';
  });
});
