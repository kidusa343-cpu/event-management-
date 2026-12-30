import { fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { THEME_COOKIE } from '@/lib/theme';

vi.mock('next/font/google', () => ({
  Cormorant_Garamond: () => ({ variable: 'font-display' }),
  Inter: () => ({ variable: 'font-body' }),
}));
const { default: GlobalError } = await import('@/app/global-error');

describe('SES-UI-07 the page shown when even the page frame could not be loaded', () => {
  afterEach(() => { document.cookie = `${THEME_COOKIE}=; path=/; max-age=0`; });

  it('is a whole page in the customer’s own appearance, without inline styles (the content policy forbids them)', () => {
    document.cookie = `${THEME_COOKIE}=dark; path=/`;
    const html = renderToStaticMarkup(<GlobalError />);
    expect(html).toMatch(/^<html lang="en" data-theme="dark" class="font-display font-body">/);
    expect(html).toContain('We couldn’t load this page');
    expect(html).not.toMatch(/<style|style=/);
  });

  it('loads the page afresh on “Try again”', () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    render(<GlobalError />, { container: document });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reload).toHaveBeenCalledOnce();
  });
});
