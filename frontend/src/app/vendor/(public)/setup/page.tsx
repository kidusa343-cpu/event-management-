import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ConfirmEmail } from '@/components/vendor/ConfirmEmail';
import { SetupForm } from '@/components/vendor/SetupForm';
import { VendorAuthShell } from '@/components/vendor/VendorAuthShell';
import { vendorLinks } from '@/lib/business';
import { loadBusiness } from '@/lib/business-server';

export const metadata: Metadata = { title: 'Set up your business' };

export default async function VendorSetupPage() {
  const context = await loadBusiness();
  if (!context) redirect(`${vendorLinks.login}?next=${encodeURIComponent(vendorLinks.setup)}`);
  if (context.business) redirect(vendorLinks.dashboard);
  return (
    <VendorAuthShell title="Every great evening begins somewhere" lede="Start with a name. Everything else can wait until you have a quiet moment." photo="/vendors/for-business/register.jpg">
      {context.user.emailVerified ? (
        <>
          <h1 className="auth__heading">Name your business</h1>
          <SetupForm />
        </>
      ) : (
        <>
          <h1 className="auth__heading">Confirm your email</h1>
          <ConfirmEmail email={context.user.email} />
        </>
      )}
    </VendorAuthShell>
  );
}
