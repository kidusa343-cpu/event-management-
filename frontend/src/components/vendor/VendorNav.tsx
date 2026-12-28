'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { vendorLinks } from '@/lib/business';
import { Icon, type IconName } from './Icon';

const ITEMS: readonly { href: string; label: string; icon: IconName }[] = [
  { href: vendorLinks.dashboard, label: 'Overview', icon: 'overview' },
  { href: vendorLinks.listings, label: 'Listings', icon: 'listings' },
  { href: vendorLinks.availability, label: 'Availability', icon: 'calendar' },
  { href: vendorLinks.bookings, label: 'Bookings', icon: 'bookings' },
  { href: vendorLinks.profile, label: 'Profile', icon: 'profile' },
];

/** The five sections: a bar at the top on wide screens, tabs within thumb's reach on phones (CSS only). */
export function VendorNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Vendor" className="vd-nav">
      <ul>
        {ITEMS.map(({ href, label, icon }) => (
          <li key={href}>
            <Link prefetch={false} href={href} className="vd-nav__link" aria-current={pathname === href || pathname.startsWith(`${href}/`) ? 'page' : undefined}>
              <Icon name={icon} />
              <span>{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
