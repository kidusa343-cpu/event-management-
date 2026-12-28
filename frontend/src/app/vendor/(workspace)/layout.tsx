import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { AccountMenu } from '@/components/vendor/AccountMenu';
import { BusinessProvider } from '@/components/vendor/BusinessContext';
import { TiltScope } from '@/components/vendor/TiltScope';
import { VendorNav } from '@/components/vendor/VendorNav';
import { VendorWordmark } from '@/components/vendor/VendorWordmark';
import { vendorLinks } from '@/lib/business';
import { loadBusiness } from '@/lib/business-server';
import { parseTheme, THEME_COOKIE } from '@/lib/theme';

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** The signed-in part of the vendor website. Each page also checks access itself (`requireBusiness`). */
export default async function VendorWorkspaceLayout({ children }: { children: ReactNode }) {
  const context = await loadBusiness();
  // Signed out, or no business yet: the page itself sends the visitor to the right place.
  if (!context?.business) return <main id="main" className="vd-main">{children}</main>;
  const { business, businesses, user, can } = context;
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    // A new key per business: nothing half-edited for one business can be saved into another.
    <BusinessProvider key={business.id} orgId={business.id} can={can}>
      <header className="vd-top vd-top--signed-in">
        <div className="vd-top__inner">
          <VendorWordmark href={vendorLinks.dashboard} />
          <VendorNav />
          <AccountMenu business={{ id: business.id, name: business.name }} businesses={businesses.map(({ id, name }) => ({ id, name }))} email={user.email} theme={theme} />
        </div>
      </header>
      <TiltScope>{children}</TiltScope>
    </BusinessProvider>
  );
}
