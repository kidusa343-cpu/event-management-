'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Progressive scroll reveal. Content is always in the DOM (accessible, indexable); only the
 * entrance animation waits for the viewport. Reduced-motion users get no animation (CSS).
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
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.05 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag ref={ref as never} className={`reveal ${className}`} data-visible={visible} {...rest}>
      {children}
    </Tag>
  );
}
