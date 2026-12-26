'use client';

import dynamic from 'next/dynamic';

/** The reset token lives in the URL fragment, which only exists in the browser: render client-side only. */
export const ResetPasswordClient = dynamic(() => import('./ResetPasswordForm').then((m) => m.ResetPasswordForm), {
  ssr: false,
  loading: () => <p role="status">Loading…</p>,
});
