import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ prefetch, children, ...rest }: { prefetch?: boolean; children: React.ReactNode; href: string }) => <a data-prefetch={String(prefetch)} {...rest}>{children}</a>,
}));
const { MarketLink } = await import('@/components/market/MarketLink');

describe('MarketLink', () => {
  it('SES-UI-05 does not preload per-person pages inside an event', () => {
    render(<MarketLink href="/my-events/abc/explore/venues" className="chip">Venues</MarketLink>);
    const link = screen.getByRole('link', { name: 'Venues' });
    expect(link).toHaveAttribute('data-prefetch', 'false');
    expect(link).toHaveClass('chip');
  });
  it('SES-UI-06 leaves the public marketplace as it was', () => {
    render(<MarketLink href="/venues/azure-cove-resort">Azure</MarketLink>);
    expect(screen.getByRole('link', { name: 'Azure' })).toHaveAttribute('data-prefetch', 'undefined');
  });
});
