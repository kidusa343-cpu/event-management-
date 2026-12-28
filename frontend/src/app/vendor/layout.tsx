import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@/styles/vendor.css';

export const metadata: Metadata = {
  title: { default: 'For vendors · Event Platform', template: '%s · Event Platform for vendors' },
  description: 'List your venue or service, set your own prices and dates, and manage every booking in one place.',
};

/** Everything under /vendor: the same platform and palette, with an interface made for running a business. */
export default function VendorSiteLayout({ children }: { children: ReactNode }) {
  return <div className="vd">{children}</div>;
}
