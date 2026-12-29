import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { RegisterForm } from '@/components/RegisterForm';
import { VendorAuthShell } from '@/components/vendor/VendorAuthShell';
import { vendorLinks } from '@/lib/business';
import { getCurrentUser } from '@/lib/server-api';

export const metadata: Metadata = { title: 'List your business' };

export default async function VendorRegisterPage() {
  // An account is an account: customers who already have one go straight to setting up their business.
  if (await getCurrentUser().catch(() => null)) redirect(vendorLinks.setup);
  return (
    <VendorAuthShell title="A seat at every celebration" lede="Create your account, name your business, and add your first listing today." photo="/vendors/for-business/register.jpg">
      <h1 className="auth__heading">Create your vendor account</h1>
      <RegisterForm business={{ signIn: vendorLinks.login, next: vendorLinks.setup }} />
      <p className="auth__switch">Already have an account? <Link prefetch={false} href={vendorLinks.login}>Sign in</Link></p>
    </VendorAuthShell>
  );
}
