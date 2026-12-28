import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Picture } from '@/components/Picture';
import { PageHead } from '@/components/vendor/Bits';
import { NewListingForm } from '@/components/vendor/NewListingForm';
import { categoryName, vendorLinks } from '@/lib/business';
import { getBusinessProfile, requireBusiness } from '@/lib/business-server';
import { exploreEntries } from '@/lib/vendors';
import { CATEGORY_PHOTOS, CATEGORY_SLUGS } from '@/lib/workspace-format';

export const metadata: Metadata = { title: 'Add a listing' };

/** Two short steps: what you offer, then its name and place. The draft opens in the editor straight away. */
export default async function NewListingPage({ searchParams }: { searchParams: Promise<{ category?: string | string[] }> }) {
  const { business, can } = await requireBusiness(vendorLinks.newListing);
  if (!can.edit) redirect(vendorLinks.listings);
  const wanted = (await searchParams).category;
  const entries = exploreEntries();
  const chosen = entries.find((e) => CATEGORY_SLUGS[e.key] === wanted);

  if (chosen) {
    const profile = await getBusinessProfile(business.id);
    return (
      <div className="vd-page">
        <PageHead eyebrow="Step 2 of 2" title={chosen.key === 'VENUES' ? 'Tell us about your venue' : `Your ${categoryName(chosen.key).toLowerCase()} listing`} back={{ href: vendorLinks.newListing, label: 'Choose something else' }}
          lede="It stays private until you publish it, and you can change everything later." />
        <div className="vd-start">
          <div className="vd-start__photo" aria-hidden="true"><Picture src={CATEGORY_PHOTOS[chosen.key].url} alt="" sizes="(max-width: 900px) 100vw, 40vw" priority className="vd-photo" /></div>
          <NewListingForm category={chosen.key} city={profile.city} country={profile.country} suggestedName={chosen.key === 'VENUES' ? '' : business.name} />
        </div>
      </div>
    );
  }
  return (
    <div className="vd-page">
      <PageHead eyebrow="Step 1 of 2" title="What would you like to list?" lede="Choose the closest match. The form that follows asks only what fits." back={{ href: vendorLinks.listings, label: 'Your listings' }} />
      <ul className="vd-grid vd-grid--categories">
        {entries.map((e, i) => (
          <li key={e.key} className="vd-tilt" data-tilt="">
            <Link prefetch={false} href={`${vendorLinks.newListing}?category=${CATEGORY_SLUGS[e.key]}`} className="vd-card vd-category">
              <Picture src={CATEGORY_PHOTOS[e.key].url} alt="" sizes="(max-width: 700px) 50vw, 20vw" priority={i < 5} className="vd-category__photo" />
              <span className="vd-category__name">{e.label}<span className="vd-category__blurb">{e.blurb}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
