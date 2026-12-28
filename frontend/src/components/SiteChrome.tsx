'use client';

import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

/** The vendor website (/vendor/…) has its own navigation. Vendor listings customers browse (/vendors/…) do not. */
export const isVendorSite = (pathname: string) => pathname === '/vendor' || pathname.startsWith('/vendor/');
const isVenueMarketplace = (pathname: string) => pathname === '/venues' || pathname.startsWith('/venues/');

/** Frames customer pages with the site header and footer; the vendor website frames its own pages. */
export function SiteChrome({ header, footer, children }: { header: ReactNode; footer: ReactNode; children: ReactNode }) {
  const pathname = usePathname();

  // Links within a page glide (`scroll-behavior: smooth`). From page to page that glide would run for most of a
  // second and swallow the wheel, so Next.js leaves it out where <html> carries this mark. The venue marketplace
  // keeps the behaviour it was approved with.
  useEffect(() => {
    const { dataset } = document.documentElement;
    if (isVenueMarketplace(pathname)) delete dataset.scrollBehavior;
    else dataset.scrollBehavior = 'smooth';
  }, [pathname]);

  if (isVendorSite(pathname)) return <>{children}</>;
  return (
    <>
      {header}
      <main id="main">{children}</main>
      {footer}
    </>
  );
}
