import type { Metadata } from 'next';
import Link from 'next/link';
import { bookingBucketSchema } from '@event-platform/shared';
import { BookingCard, Empty, PageHead } from '@/components/vendor/Bits';
import { Strip } from '@/components/vendor/Strip';
import { BUCKETS, vendorLinks } from '@/lib/business';
import { getBusinessBookings, requireBusiness } from '@/lib/business-server';

export const metadata: Metadata = { title: 'Bookings' };

export default async function VendorBookingsPage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  const wanted = bookingBucketSchema.safeParse((await searchParams).show);
  const { business } = await requireBusiness(wanted.success ? vendorLinks.bucket(wanted.data) : vendorLinks.bookings);
  const list = await getBusinessBookings(business.id, wanted.success ? wanted.data : 'confirmed');
  const bucket = BUCKETS.find((b) => b.key === list.bucket)!;

  return (
    <div className="vd-page">
      <PageHead eyebrow="Bookings" title="Your bookings" lede={list.counts.new > 0 && list.bucket !== 'new' ? <Link prefetch={false} href={vendorLinks.bucket('new')}>{list.counts.new === 1 ? 'One request is' : `${list.counts.new} requests are`} waiting for your answer</Link> : undefined} />
      <Strip label="Bookings by status" className="vd-tabs vd-tabs--links" current={list.bucket}>
        <ul>
          {BUCKETS.map((b) => (
            <li key={b.key}>
              <Link prefetch={false} scroll={false} href={vendorLinks.bucket(b.key)} className="vd-tab" aria-current={b.key === list.bucket ? 'page' : undefined} data-calling={(b.key === 'new' && list.counts.new > 0) || undefined}>
                {b.label} <span className="vd-tab__count">{list.counts[b.key]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Strip>
      <section aria-labelledby="bucket-h">
        <h2 id="bucket-h" className="visually-hidden">{bucket.label}</h2>
        <p className="vd-bucket__hint">{bucket.hint}</p>
        {list.items.length === 0 ? <Empty icon="bookings" title={bucket.empty} /> : <ul className="vd-grid vd-grid--cards">{list.items.map((b) => <li key={`${b.source}-${b.id}`}><BookingCard b={b} /></li>)}</ul>}
        {list.hasMore && <p className="vd-bucket__hint">Showing the first {list.items.length}.</p>}
      </section>
    </div>
  );
}
