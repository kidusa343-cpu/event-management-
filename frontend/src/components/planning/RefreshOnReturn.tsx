'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Selections made in another tab (or by someone helping) show up, with the new total, on coming back to this one. */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') router.refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [router]);
  return null;
}
