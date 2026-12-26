import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/AuthShell';
import { ForgotPasswordForm } from '@/components/ForgotPasswordForm';

export const metadata: Metadata = { title: 'Forgot password' };

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="Reset your password" lede="We will email you a single-use link." image="/venues/villa-serena/2.jpg">
      <h1 className="auth__heading">Forgot password</h1>
      <ForgotPasswordForm />
      <p className="field-hint">
        Development note: email delivery is not connected yet — in development the reset link is written to the API log.
      </p>
      <p className="auth__switch"><Link href="/login">Back to sign in</Link></p>
    </AuthShell>
  );
}
