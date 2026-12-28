import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHead } from '@/components/vendor/Bits';
import { ProfileForm } from '@/components/vendor/ProfileForm';
import { vendorLinks } from '@/lib/business';
import { getBusinessProfile, requireBusiness } from '@/lib/business-server';

export const metadata: Metadata = { title: 'Business profile' };

const ROLES = { OWNER: 'the owner', MANAGER: 'a manager', STAFF: 'a team member' } as const;

export default async function VendorProfilePage() {
  const { business, user } = await requireBusiness(vendorLinks.profile);
  const profile = await getBusinessProfile(business.id);
  return (
    <div className="vd-page">
      <PageHead eyebrow="Profile" title="Your business profile" lede="A few honest lines go a long way with someone planning a big day." />
      <ProfileForm key={business.id} profile={profile} />
      <p className="vd-footnote">Signed in as {user.email}, {ROLES[profile.myRole]} of this business. <Link prefetch={false} href="/account">Password and sessions</Link></p>
    </div>
  );
}
