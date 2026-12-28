import Link from 'next/link';
import type { PublicUser } from '@event-platform/shared';
import type { Theme } from '@/lib/theme';
import { LogoutButton } from './LogoutButton';
import { PlanningNavLink } from './planning/PlanningNavLink';
import { NavLink, SiteNav } from './SiteNav';
import { ThemeSwitcher } from './ThemeSwitcher';

export function SiteHeader({ user, theme }: { user: PublicUser | null; theme: Theme }) {
  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link prefetch={false} href={user ? '/venues' : '/'} className="wordmark" aria-label="Event Platform home">
          <span className="wordmark__mark" aria-hidden="true" />
          <span className="wordmark__text">Event Platform</span>
        </Link>
        <SiteNav>
          <nav aria-label="Main" className="site-nav__links">
            <ul>
              <li><NavLink href="/explore">Explore</NavLink></li>
              <li><NavLink href="/venues">Venues</NavLink></li>
              {user && <li><NavLink href="/my-events">My events</NavLink></li>}
              {user && <li><PlanningNavLink /></li>}
              {user && <li><NavLink href="/vendor">Manage</NavLink></li>}
              {user ? (
                <>
                  <li><NavLink href="/account">Account</NavLink></li>
                  <li><LogoutButton /></li>
                </>
              ) : (
                <>
                  <li><NavLink href="/login">Sign in</NavLink></li>
                  <li><Link prefetch={false} href="/register" className="button button--primary button--small">Create account</Link></li>
                </>
              )}
            </ul>
          </nav>
          <ThemeSwitcher initial={theme} />
        </SiteNav>
      </div>
    </header>
  );
}
