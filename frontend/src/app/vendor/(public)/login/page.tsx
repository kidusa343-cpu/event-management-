import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/LoginForm';
import { VendorAuthShell } from '@/components/vendor/VendorAuthShell';
import { vendorLinks } from '@/lib/business';
import { safeNextPath } from '@/lib/safe-redirect';
import { getCurrentUser } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Sign in' };

export default async function VendorLoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const raw = (await searchParams).next;
  const next = typeof raw === 'string' ? safeNextPath(raw, vendorLinks.dashboard) : vendorLinks.dashboard;
  if (await getCurrentUser().catch(() => null)) redirect(next);
  return (
    <VendorAuthShell title="Good to see you again" lede="Your bookings, dates and listings are just as you left them." photo="/vendors/for-business/sign-in.jpg">
      <h1 className="auth__heading">Vendor sign in</h1>
      <LoginForm next={next} home={vendorLinks.dashboard} />
      <p className="auth__switch">New here? <Link prefetch={false} href={vendorLinks.register}>List your business</Link></p>
    </VendorAuthShell>
  );
}
