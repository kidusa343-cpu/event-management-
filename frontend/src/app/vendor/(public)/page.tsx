import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Picture } from '@/components/Picture';
import { Icon, type IconName } from '@/components/vendor/Icon';
import { vendorLinks } from '@/lib/business';
import { loadBusiness } from '@/lib/business-server';
import { exploreEntries } from '@/lib/vendors';
import { CATEGORY_PHOTOS } from '@/lib/workspace-format';

const PROMISES: readonly { icon: IconName; title: string; text: string }[] = [
  { icon: 'tag', title: 'Your prices, exactly', text: 'Set every package and extra yourself. A booking keeps the price the customer agreed to, even if you change it later.' },
  { icon: 'calendar', title: 'Your calendar decides', text: 'Customers can only book the dates you leave open, and the same date is never sold twice.' },
  { icon: 'photo', title: 'Shown at its best', text: 'Large photographs, clear prices and your own words, on the marketplace where people plan their events.' },
];

const STEPS = [
  { title: 'Tell us about your business', text: 'Its name, and a few lines customers will read.' },
  { title: 'Add what you offer', text: 'A venue, a fleet, a menu: the form asks only what fits your category.' },
  { title: 'Publish when you are ready', text: 'A short checklist shows what is missing. You can unpublish at any time.' },
] as const;

export default async function VendorWelcomePage() {
  const context = await loadBusiness().catch(() => null);
  if (context?.business) redirect(vendorLinks.dashboard);
  const start = context ? vendorLinks.setup : vendorLinks.register;

  return (
    <div className="vd-welcome">
      <section className="vd-hero vd-hero--welcome" aria-labelledby="welcome-h">
        <Picture src="/vendors/for-business/welcome.jpg" alt="" sizes="100vw" priority className="vd-hero__photo" />
        <div className="vd-hero__veil" aria-hidden="true" />
        <div className="vd-hero__text">
          <p className="eyebrow eyebrow--light">For venues and event professionals</p>
          <h1 id="welcome-h" className="display display--hero">Your craft, beautifully presented</h1>
          <p className="vd-hero__lede">List your venue or service, set your own prices and dates, and look after every booking in one calm place.</p>
          <div className="vd-hero__actions">
            <Link prefetch={false} href={start} className="button button--light button--large button--arrow">List your business</Link>
            {!context && <Link prefetch={false} href={vendorLinks.login} className="button button--glass button--large">Sign in</Link>}
          </div>
        </div>
      </section>

      <section className="vd-page vd-page--flush" aria-label="What you get">
        <ul className="vd-grid vd-grid--3 vd-lift">
          {PROMISES.map((p) => (
            <li key={p.title} className="vd-tilt" data-tilt="">
              <div className="vd-card vd-promise">
                <span className="vd-seal"><Icon name={p.icon} /></span>
                <h2>{p.title}</h2>
                <p>{p.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="vd-page" aria-labelledby="categories-h">
        <header className="vd-section-head">
          <div>
            <p className="eyebrow">Ten ways to be part of the day</p>
            <h2 id="categories-h" className="section__title">What do you offer?</h2>
          </div>
        </header>
        <ul className="vd-grid vd-grid--categories">
          {exploreEntries().map((e) => (
            <li key={e.key} className="vd-tilt" data-tilt="">
              <Link prefetch={false} href={context ? vendorLinks.setup : vendorLinks.register} className="vd-card vd-category">
                <Picture src={CATEGORY_PHOTOS[e.key].url} alt="" sizes="(max-width: 700px) 50vw, 20vw" className="vd-category__photo" />
                <span className="vd-category__name">{e.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="vd-page" aria-labelledby="steps-h">
        <header className="vd-section-head">
          <div>
            <p className="eyebrow">Three steps</p>
            <h2 id="steps-h" className="section__title">From sign-up to your first listing</h2>
          </div>
        </header>
        <ol className="vd-grid vd-grid--3 vd-steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className="vd-card vd-step">
              <span className="vd-step__number" aria-hidden="true">{i + 1}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
        <p className="vd-center"><Link prefetch={false} href={start} className="button button--primary button--large button--arrow">List your business</Link></p>
      </section>
    </div>
  );
}
