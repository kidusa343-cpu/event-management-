import Link from 'next/link';
import type { ReactNode } from 'react';
import type { BusinessBooking } from '@event-platform/shared';
import { Picture } from '@/components/Picture';
import { BOOKING_STATUS, dateParts, vendorLinks, type Tone } from '@/lib/business';
import { formatPrice } from '@/lib/vendor-format';
import { Icon, type IconName } from './Icon';

/** The top of every vendor page: where you are, one line of help, and the page's main action. */
export function PageHead({ eyebrow, title, lede, back, children }: { eyebrow?: string; title: string; lede?: ReactNode; back?: { href: string; label: string }; children?: ReactNode }) {
  return (
    <header className="vd-head">
      {back && <Link prefetch={false} href={back.href} className="vd-back"><Icon name="left" />{back.label}</Link>}
      <div className="vd-head__row">
        <div>
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1 className="display display--medium">{title}</h1>
          {lede && <p className="vd-head__lede">{lede}</p>}
        </div>
        {children && <div className="vd-head__actions">{children}</div>}
      </div>
    </header>
  );
}

export function StatusPill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`status-pill status-pill--${tone} vd-pill`}>{children}</span>;
}

/** An empty section says what will appear here and offers the next step. */
export function Empty({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: { href: string; label: string } }) {
  return (
    <div className="vd-empty">
      <span className="vd-seal"><Icon name={icon} /></span>
      <p className="vd-empty__title">{title}</p>
      {children && <p>{children}</p>}
      {action && <Link prefetch={false} href={action.href} className="button button--primary button--small">{action.label}</Link>}
    </div>
  );
}

/** A photo, or a calm panel with the listing's initial while it has none. */
export function CardPhoto({ image, name, sizes, priority = false, className = '' }: { image: { url: string; alt: string } | null; name: string; sizes: string; priority?: boolean; className?: string }) {
  return image ? (
    <Picture src={image.url} alt="" sizes={sizes} priority={priority} className={`vd-photo ${className}`.trim()} />
  ) : (
    <span className={`vd-photo vd-photo--none ${className}`.trim()} aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>
  );
}

/** "10 – 12 Feb" as a small calendar leaf that floats above the photo. */
export function DateLeaf({ date }: { date: string }) {
  const d = dateParts(date);
  return (
    <span className="vd-leaf" aria-hidden="true">
      <span className="vd-leaf__month">{d.month}</span>
      <span className="vd-leaf__day">{d.day}</span>
      <span className="vd-leaf__weekday">{d.weekday}</span>
    </span>
  );
}

/** One booking as a card: the photo of what was booked, who booked it, when, and for how much. */
export function BookingCard({ b }: { b: BusinessBooking }) {
  const status = BOOKING_STATUS[b.status];
  const what = b.option?.name ?? b.listing.name;
  return (
    <article className="vd-tilt" data-tilt="" data-testid={`booking-${b.id}`}>
      <Link prefetch={false} href={vendorLinks.booking(b)} className="vd-card vd-booking" data-status={b.status}>
        <span className="vd-card__media"><CardPhoto image={b.image} name={what} sizes="(max-width: 700px) 100vw, 50vw" /></span>
        <DateLeaf date={b.startDate} />
        <span className="vd-booking__body">
          <StatusPill tone={status.tone}>{status.label}</StatusPill>
          <span className="vd-card__title">{what}</span>
          <span className="vd-booking__line">{b.customer.name}</span>
          <span className="vd-booking__line vd-booking__line--quiet">{b.when}{b.hours ? ` · ${b.hours}` : ''}</span>
          <span className="vd-card__foot">
            <strong className="vd-price">{formatPrice(b.totalMinor, b.currency)}</strong>
            <span className="vd-card__cta">{b.status === 'PENDING' ? 'Answer' : 'Open'}</span>
          </span>
        </span>
      </Link>
    </article>
  );
}
