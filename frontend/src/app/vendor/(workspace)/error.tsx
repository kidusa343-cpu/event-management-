'use client';

import { LoadError } from '@/components/LoadError';

/** Keeps the vendor navigation in place when one page could not be loaded. */
export default function VendorPageError({ reset }: { error: Error; reset: () => void }) {
  return <LoadError reset={reset} />;
}
