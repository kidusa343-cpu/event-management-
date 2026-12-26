'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api-client';

type State = 'checking' | 'ok' | 'unavailable' | 'unreachable';

const LABELS: Record<State, string> = {
  checking: 'Checking API status…',
  ok: 'API and database are available.',
  unavailable: 'API is running but the database is unavailable.',
  unreachable: 'API is unreachable.',
};

export function HealthStatus() {
  const [state, setState] = useState<State>('checking');

  useEffect(() => {
    let active = true;
    api
      .readiness()
      .then((r) => active && setState(r.status === 'ok' ? 'ok' : 'unavailable'))
      .catch(() => active && setState('unreachable'));
    return () => {
      active = false;
    };
  }, []);

  return (
    <p role="status" aria-live="polite" data-state={state}>
      {LABELS[state]}
    </p>
  );
}
