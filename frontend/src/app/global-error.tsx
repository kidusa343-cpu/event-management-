'use client';

import { LoadProblem } from '@/components/LoadError';
import { fontVariables } from '@/lib/fonts';
import { parseTheme, THEME_COOKIE } from '@/lib/theme';
import './globals.css';
import '@/styles/planning.css';

/**
 * Replaces the whole page when not even its frame (layout.tsx) could be loaded, such as when the connection
 * drops half-way. Next.js's own version styles itself inline, which the content policy forbids.
 */
export default function GlobalError() {
  const theme = typeof document === 'undefined' ? undefined : new RegExp(`(?:^|; )${THEME_COOKIE}=([^;]*)`).exec(document.cookie)?.[1];
  return (
    <html lang="en" data-theme={parseTheme(theme)} className={fontVariables} suppressHydrationWarning>
      <body>
        <main>
          <LoadProblem retry={() => window.location.reload()} />
        </main>
      </body>
    </html>
  );
}
