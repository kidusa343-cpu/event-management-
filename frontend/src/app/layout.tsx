import type { Metadata, Viewport } from 'next';
import { Cormorant_Garamond, Inter } from 'next/font/google';
import { cookies, headers } from 'next/headers';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { NavigationProgress } from '@/components/NavigationProgress';
import { RefreshOnReturn } from '@/components/RefreshOnReturn';
import { SiteChrome } from '@/components/SiteChrome';
import { SiteHeader } from '@/components/SiteHeader';
import { getCurrentUser } from '@/lib/server-api';
import { parseTheme, THEME_COOKIE } from '@/lib/theme';
import './globals.css';
import '@/styles/planning.css';

// Self-hosted at build time by next/font (no runtime requests to third parties; CSP font-src 'self').
const display = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '500', '600', '700'], style: ['normal', 'italic'], variable: '--font-display', display: 'swap' });
const body = Inter({ subsets: ['latin'], variable: '--font-body', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Event Platform', template: '%s · Event Platform' },
  description: 'Discover remarkable venues, schedule your date and plan every detail of your event.',
};

export const viewport: Viewport = { colorScheme: 'light dark' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Reading request headers opts every route into dynamic rendering so the per-request CSP nonce applies.
  await headers();
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const user = await getCurrentUser().catch(() => null);
  return (
    <html lang="en" data-theme={theme} className={`${display.variable} ${body.variable}`}>
      <body>
        <a href="#main" className="skip-link">Skip to content</a>
        <NavigationProgress />
        <RefreshOnReturn />
        <SiteChrome
          header={<SiteHeader user={user} theme={theme} />}
          footer={(
            <footer className="site-footer">
              <div className="container site-footer__inner">
                <div className="site-footer__brand">
                  <p className="wordmark"><span className="wordmark__mark" aria-hidden="true" /><span className="wordmark__text">Event Platform</span></p>
                  <p className="site-footer__tagline">Remarkable venues, your own date and hours, and every detail in one place.</p>
                </div>
                <nav aria-label="Footer" className="site-footer__nav">
                  <ul>
                    <li><Link prefetch={false} href="/explore">Explore vendors</Link></li>
                    <li><Link prefetch={false} href="/venues">Browse venues</Link></li>
                    <li><Link prefetch={false} href="/my-events">My Events</Link></li>
                    <li><Link prefetch={false} href="/account">Account</Link></li>
                    <li><Link prefetch={false} href="/vendor">For vendors</Link></li>
                  </ul>
                </nav>
                <p className="site-footer__note">
                  Venue and vendor photography via Unsplash (Unsplash License); vehicle photos via Wikimedia Commons, credited on each photo.
                </p>
              </div>
            </footer>
          )}
        >
          {children}
        </SiteChrome>
      </body>
    </html>
  );
}
