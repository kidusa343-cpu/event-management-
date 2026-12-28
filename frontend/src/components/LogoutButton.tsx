'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api-client';

export function LogoutButton({ to = '/login', className = 'link-button' }: { to?: string; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function logout() {
    setBusy(true);
    try {
      await api.logout();
    } catch {
      // Session may already be gone; either way continue to the signed-out state.
    }
    router.push(to);
    router.refresh();
  }
  return (
    <button type="button" className={className} onClick={logout} disabled={busy}>
      {busy ? 'Signing out…' : 'Sign out'}
    </button>
  );
}
