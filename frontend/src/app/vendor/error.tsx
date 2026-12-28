'use client';

import { LoadError } from '@/components/LoadError';

/** Also covers the vendor layout itself, which is why it brings its own <main>. */
export default function VendorErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <main id="main" className="vd-main"><LoadError reset={reset} /></main>;
}
