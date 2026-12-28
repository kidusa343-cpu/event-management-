import Link from 'next/link';
import { vendorLinks } from '@/lib/business';

export default function VendorNotFound() {
  return (
    <div className="vd-page vd-page--narrow">
      <p className="eyebrow">Not found</p>
      <h1 className="display display--medium">This page isn’t here</h1>
      <p>It may have been deleted, or it belongs to another business.</p>
      <p><Link prefetch={false} href={vendorLinks.dashboard} className="button button--primary">Back to your overview</Link></p>
    </div>
  );
}
