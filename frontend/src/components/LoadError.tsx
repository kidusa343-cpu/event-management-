'use client';

import { useRouter } from 'next/navigation';
import { startTransition } from 'react';

/** What customers read when a page could not be loaded (busy or unreachable server). */
export function LoadProblem({ retry }: { retry: () => void }) {
  return (
    <div className="container section section--narrow" role="alert">
      <p className="eyebrow">Just a moment</p>
      <h1 className="display display--dark">We couldn’t load this page</h1>
      <p>The service is busy or can’t be reached right now. Anything already saved is safe. Please try again in a moment.</p>
      <button type="button" className="button button--primary" onClick={retry}>Try again</button>
    </div>
  );
}

/** Shown inside the site's frame; trying again asks the server afresh. */
export function LoadError({ reset }: { reset: () => void }) {
  const router = useRouter();
  function retry() {
    startTransition(() => {
      router.refresh();
      reset();
    });
  }
  return <LoadProblem retry={retry} />;
}
