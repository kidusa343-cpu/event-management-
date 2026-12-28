'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogoutButton } from '@/components/LogoutButton';
import { ThemeSwitcher } from '@/components/ThemeSwitcher';
import { rememberBusiness, vendorLinks } from '@/lib/business';
import type { Theme } from '@/lib/theme';
import { Icon } from './Icon';
import { usePopover } from './use-popover';

/** Business name, switching between businesses, appearance, the marketplace and signing out. */
export function AccountMenu({ business, businesses, email, theme }: { business: { id: string; name: string }; businesses: readonly { id: string; name: string }[]; email: string; theme: Theme }) {
  const router = useRouter();
  const { open, root, toggle, close, onToggle } = usePopover<HTMLDivElement>();

  function change(id: string) {
    rememberBusiness(id);
    close();
    router.push(vendorLinks.dashboard);
    router.refresh();
  }

  return (
    <div ref={root} className="vd-account">
      <button
        ref={toggle}
        type="button"
        className="vd-account__toggle"
        aria-expanded={open}
        aria-controls="vd-account-panel"
        aria-label={`Account menu, ${business.name}`}
        onClick={onToggle}
      >
        <span className="vd-monogram" aria-hidden="true">{business.name.trim().charAt(0).toUpperCase()}</span>
        <span className="vd-account__name">{business.name}</span>
        <Icon name="down" />
      </button>
      <div id="vd-account-panel" className="vd-account__panel" hidden={!open}>
        <p className="vd-account__who"><strong>{business.name}</strong><span>{email}</span></p>
        {businesses.length > 1 && (
          <div className="vd-account__group">
            <p className="vd-label" id="vd-switch">Your businesses</p>
            <ul aria-labelledby="vd-switch">
              {businesses.map((b) => (
                <li key={b.id}>
                  <button type="button" className="vd-account__item" aria-pressed={b.id === business.id} onClick={() => change(b.id)}>
                    <span>{b.name}</span>
                    {b.id === business.id && <Icon name="check" />}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="vd-account__group">
          <Link prefetch={false} href="/venues" className="vd-account__item"><span>Visit the marketplace</span><Icon name="store" /></Link>
        </div>
        <div className="vd-account__group"><ThemeSwitcher initial={theme} /></div>
        <div className="vd-account__group"><LogoutButton to={vendorLinks.login} className="vd-account__item" /></div>
      </div>
    </div>
  );
}
