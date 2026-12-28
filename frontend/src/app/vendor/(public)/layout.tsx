import Link from 'next/link';
import type { ReactNode } from 'react';
import { TiltScope } from '@/components/vendor/TiltScope';
import { VendorWordmark } from '@/components/vendor/VendorWordmark';
import { loadBusiness } from '@/lib/business-server';
import { vendorLinks } from '@/lib/business';

/** The pages anyone can open: welcome, sign in, register, and setting up a business. */
export default async function VendorPublicLayout({ children }: { children: ReactNode }) {
  const context = await loadBusiness().catch(() => null);
  return (
    <>
      <header className="vd-top">
        <div className="vd-top__inner">
          <VendorWordmark href={vendorLinks.home} />
          <nav aria-label="Vendor" className="vd-top__links">
            <Link prefetch={false} href="/venues" className="vd-top__quiet">Marketplace</Link>
            {context
              ? <Link prefetch={false} href={context.business ? vendorLinks.dashboard : vendorLinks.setup} className="button button--primary button--small">{context.business ? 'Your dashboard' : 'Set up your business'}</Link>
              : <Link prefetch={false} href={vendorLinks.login} className="button button--primary button--small">Sign in</Link>}
          </nav>
        </div>
      </header>
      <TiltScope>{children}</TiltScope>
    </>
  );
}
