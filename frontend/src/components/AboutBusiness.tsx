import type { VendorDetail } from '@event-platform/shared';

/** Who is behind a listing, in the business's own words. Shown to customers and in the vendor's profile preview. */
export function AboutBusiness({ business, id }: { business: NonNullable<VendorDetail['business']>; id: string }) {
  const place = [business.city, business.country].filter(Boolean).join(', ');
  return (
    <>
      <h2 id={id} className="section__title section__title--small">Meet {business.name}</h2>
      {business.about.split(/\n{2,}/).map((p, i) => <p key={i} className="prose">{p}</p>)}
      {place && <p className="field-hint">Based in {place}</p>}
    </>
  );
}
