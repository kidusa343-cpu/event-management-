'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode } from 'react';

/**
 * One navigation landmark for every screen size. On small screens the links and the appearance
 * switcher collapse behind a "Menu" disclosure button; on wide screens the panel is always shown.
 * The menu closes on navigation, on Escape (focus returns to the button) and on a click outside it.
 */
export function SiteNav({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const [openedAt, setOpenedAt] = useState(pathname);

  // Route changed while the menu was open (e.g. back/forward): close it.
  if (open && openedAt !== pathname) {
    setOpen(false);
    setOpenedAt(pathname);
  }

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      setOpen(false);
      toggleRef.current?.focus();
    }
    function onPointerDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  function closeAfterNavigation(e: MouseEvent) {
    if ((e.target as HTMLElement).closest('a')) setOpen(false);
  }

  function toggle() {
    setOpenedAt(pathname);
    setOpen((o) => !o);
  }

  return (
    <div ref={rootRef} className="site-nav" data-open={open}>
      <button ref={toggleRef} type="button" className="site-nav__toggle" aria-expanded={open} aria-controls="site-nav-panel"
        onClick={toggle}>
        <span className="site-nav__toggle-icon" aria-hidden="true" />
        <span>{open ? 'Close' : 'Menu'}</span>
      </button>
      <div id="site-nav-panel" className="site-nav__panel" onClick={closeAfterNavigation}>
        {children}
      </div>
    </div>
  );
}

/**
 * A main-navigation link that marks the current section with `aria-current="page"`. Not prefetched: these
 * pages are rendered per person, and preloading all of them on every page and after every save multiplied the API calls.
 */
export function NavLink({ href, also = [], children, ...rest }: ComponentProps<typeof Link> & { href: string; /** Other addresses of the same section. */ also?: readonly string[] }) {
  const pathname = usePathname();
  const current = [href, ...also].some((h) => pathname === h || (h !== '/' && pathname.startsWith(`${h}/`)));
  return (
    <Link prefetch={false} href={href} aria-current={current ? 'page' : undefined} {...rest}>
      {children}
    </Link>
  );
}
