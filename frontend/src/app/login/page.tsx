import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/AuthShell';
import { LoginForm } from '@/components/LoginForm';
import { getCurrentUser } from '@/lib/server-api';
import { safeNextPath } from '@/lib/safe-redirect';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const raw = (await searchParams).next;
  const next = typeof raw === 'string' ? safeNextPath(raw) : undefined;
  if (await getCurrentUser().catch(() => null)) redirect(next ?? '/venues');
  return (
    <AuthShell title="Welcome back" lede="Sign in to save venues, request dates and follow your bookings." image="/venues/rosewood-garden-estate/2.jpg">
      <h1 className="auth__heading">Sign in</h1>
      <LoginForm next={next} />
      <p className="auth__switch">New here? <Link href="/register">Create an account</Link></p>
    </AuthShell>
  );
}
