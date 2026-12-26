import type { ReactNode } from 'react';

/**
 * Re-mounted on every navigation (unlike layout.tsx), so each page enters with a short fade/rise.
 * Pure CSS (opacity + translate only, no layout work); disabled for reduced motion.
 */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
