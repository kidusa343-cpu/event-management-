import Link from 'next/link';

export function VendorWordmark({ href }: { href: string }) {
  return (
    <Link prefetch={false} href={href} className="wordmark vd-wordmark" aria-label="Event Platform for vendors">
      <span className="wordmark__mark" aria-hidden="true" />
      <span className="wordmark__text">Event Platform</span>
      <span className="vd-wordmark__tag">Vendors</span>
    </Link>
  );
}
