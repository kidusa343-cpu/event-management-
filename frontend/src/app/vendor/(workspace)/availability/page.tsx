import type { Metadata } from 'next';
import Link from 'next/link';
import { BOOKING_MODES, calendarMonthSchema, type CalendarTarget } from '@event-platform/shared';
import { CardPhoto, Empty, PageHead } from '@/components/vendor/Bits';
import { CalendarBoard } from '@/components/vendor/CalendarBoard';
import { Strip } from '@/components/vendor/Strip';
import { LISTING_STATUS, categoryName, optionNoun, vendorLinks } from '@/lib/business';
import { getCalendar, getListing, getListings, requireBusiness } from '@/lib/business-server';

export const metadata: Metadata = { title: 'Availability' };

const first = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined);

export default async function VendorAvailabilityPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const listingId = first(query['listing']);
  const optionId = first(query['option']);
  const { business, can } = await requireBusiness(listingId ? vendorLinks.calendar(listingId, optionId) : vendorLinks.availability);
  const all = await getListings(business.id);
  const listings = [...all.filter((l) => l.status === 'PUBLISHED'), ...all.filter((l) => l.status !== 'PUBLISHED')];
  const card = listings.find((l) => l.id === listingId) ?? listings[0];

  if (!card) {
    return (
      <div className="vd-page">
        <PageHead eyebrow="Availability" title="Your calendar" />
        <Empty icon="calendar" title="No calendar yet" {...(can.edit ? { action: { href: vendorLinks.newListing, label: 'Add your first listing' } } : {})}>Every listing brings its own calendar.</Empty>
      </div>
    );
  }

  const month = calendarMonthSchema.safeParse(first(query['month']));
  const load = (target: CalendarTarget, id: string) => getCalendar(business.id, target, id, month.success ? month.data : undefined);
  // The list mostly says which calendar this will be, so that one is loaded together with the listing.
  const likely = card.kind === 'VENUE' ? load('venue', card.id) : optionId ? load('option', optionId) : card.optionCount === 1 ? null : load('listing', card.id);
  const [listing, loaded] = await Promise.all([getListing(business.id, card.id), likely?.catch(() => null)]);
  const options = listing.kind === 'VENDOR' ? listing.options : [];
  // A listing that sells a single thing goes straight to that thing's calendar.
  const option = options.find((o) => o.id === optionId) ?? (options.length === 1 && !query['whole'] ? options[0] : undefined);
  const [target, id] = listing.kind === 'VENUE' ? (['venue', listing.id] as const) : option ? (['option', option.id] as const) : (['listing', listing.id] as const);
  const calendar = loaded?.target === target && loaded.id === id ? loaded : await load(target, id);
  const [one, many] = listing.kind === 'VENDOR' ? optionNoun(listing.category) : ['', ''];
  const whole = `${vendorLinks.calendar(listing.id)}&whole=1`;

  return (
    <div className="vd-page">
      <PageHead eyebrow="Availability" title="Your calendar" lede="Customers can only book the dates you leave open. What you change here counts at once." />
      {listings.length > 1 && (
        <Strip label="Listings" className="vd-picker" current={listing.id}>
          <ul>
            {listings.map((l) => (
              <li key={l.id}>
                <Link prefetch={false} scroll={false} href={vendorLinks.calendar(l.id)} className="vd-pick" aria-current={l.id === listing.id ? 'true' : undefined}>
                  <CardPhoto image={l.coverImage} name={l.name} sizes="80px" />
                  <span><strong>{l.name}</strong><span className="field-hint">{categoryName(l.category)}{l.status === 'PUBLISHED' ? '' : `, ${LISTING_STATUS[l.status].label.toLowerCase()}`}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </Strip>
      )}
      {options.length > 0 && (
        <nav aria-label={`Calendars of ${listing.name}`} className="vd-switcher">
          <ul>
            <li><Link prefetch={false} scroll={false} href={whole} aria-current={option ? undefined : 'true'}>The whole listing</Link></li>
            {options.map((o) => <li key={o.id}><Link prefetch={false} scroll={false} href={vendorLinks.calendar(listing.id, o.id)} aria-current={o.id === option?.id ? 'true' : undefined}>{o.name}</Link></li>)}
          </ul>
          <p className="field-hint">
            {option
              ? `Dates you switch off here only affect ${option.name}.`
              : `Dates you switch off here close every one of your ${many}.${BOOKING_MODES[listing.category].kind === 'PERIOD' ? ` Choose a ${one} to set its booking periods.` : ''}`}
          </p>
        </nav>
      )}
      <CalendarBoard key={`${calendar.target}-${calendar.id}-${calendar.month}`} calendar={calendar} canEdit={can.edit} />
    </div>
  );
}
