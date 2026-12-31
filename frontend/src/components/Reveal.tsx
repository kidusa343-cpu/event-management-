'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Progressive scroll reveal. Content can always be seen as the server sends it; only a section the script finds below
 * (or above) the screen waits, hidden, for its entrance. So a page whose scripts are slow or missing is never blank.
 * Reduced-motion users get no animation (CSS).
 */
interface RevealProps {
  children: ReactNode;
  as?: 'section' | 'div';
  className?: string;
  id?: string;
  'aria-labelledby'?: string;
}

export function Reveal({ children, as: Tag = 'section', className = '', ...rest }: RevealProps) {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      const id = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(id);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          setWaiting(false);
          observer.disconnect();
          return;
        }
        const box = entries.at(-1)?.boundingClientRect;
        // What can be seen already stays: taking it away would flicker. The last tenth is as in `rootMargin` below.
        if (box && (box.top >= window.innerHeight * 0.9 || box.bottom <= 0)) setWaiting(true);
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.05 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag ref={ref as never} className={`reveal ${className}`} data-visible={visible} data-waiting={waiting || undefined} {...rest}>
      {children}
    </Tag>
  );
}
