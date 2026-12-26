import type { Metadata } from 'next';
import { AuthShell } from '@/components/AuthShell';
import { ResetPasswordClient } from '@/components/ResetPasswordClient';

export const metadata: Metadata = { title: 'Set a new password', referrer: 'no-referrer' };

export default function ResetPasswordPage() {
  return (
    <AuthShell title="Set a new password" lede="Choose a long passphrase you do not use elsewhere." image="/venues/villa-serena/2.jpg">
      <h1 className="auth__heading">Set a new password</h1>
      <ResetPasswordClient />
    </AuthShell>
  );
}
