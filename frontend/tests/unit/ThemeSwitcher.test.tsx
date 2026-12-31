import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeSwitcher } from '@/components/ThemeSwitcher';
import { THEMES } from '@/lib/theme';

afterEach(() => {
  delete document.documentElement.dataset['theme'];
  delete (document as Partial<Document>).startViewTransition;
  vi.unstubAllGlobals();
});

const radio = (name: string) => screen.getByRole('radio', { name });

describe('THEME-02 ThemeSwitcher', () => {
  it('offers Classic, Dark and Light with the current mode checked', () => {
    render(<ThemeSwitcher initial="classic" />);
    const group = screen.getByRole('radiogroup', { name: 'Appearance' });
    expect(group).toBeInTheDocument();
    expect(radio('Classic')).toBeChecked();
    expect(radio('Dark')).not.toBeChecked();
    expect(radio('Light')).not.toBeChecked();
  });

  it('switches and persists the mode', async () => {
    render(<ThemeSwitcher initial="classic" />);
    await userEvent.setup().click(radio('Light'));
    expect(radio('Light')).toBeChecked();
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(document.cookie).toContain('theme=light');
  });

  it('shows an icon of its own for every mode; its name is for screen readers and the tooltip', async () => {
    render(<ThemeSwitcher initial="classic" />);
    const options = THEMES.map((_, i) => within(screen.getByRole('radiogroup')).getAllByRole('radio')[i]!.closest('label')!);
    for (const [i, name] of ['Classic', 'Dark', 'Light'].entries()) {
      expect(options[i]).toHaveAttribute('title', name);
      expect(options[i]!.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(1);
      expect(within(options[i]!).getByText(name)).toHaveClass('visually-hidden'); // no text beside the icon
    }
    expect(new Set(options.map((o) => o.querySelector('svg')!.innerHTML)).size).toBe(3);
    // The chosen one, and only that one, is marked.
    await userEvent.click(options[1]!);
    expect(options.map((o) => o.dataset['active'])).toEqual(['false', 'true', 'false']);
  });

  it('shows the mode the page is in, not the one it was in when its part of the page was made', () => {
    document.documentElement.dataset['theme'] = 'dark'; // chosen on another page since
    render(<ThemeSwitcher initial="classic" />);
    expect(radio('Dark')).toBeChecked();
    expect(renderToString(<ThemeSwitcher initial="light" />)).toMatch(/data-active="true"[^>]*title="Light"|title="Light"[^>]*data-active="true"/); // the server knows only the cookie
  });
});

describe('THEME-03 the change of mode', () => {
  /** A browser that can fade from one state of the page to the next. */
  function fading() {
    const start = vi.fn((change: () => void) => {
      change();
      return { ready: Promise.reject(new DOMException('skipped', 'AbortError')), skipTransition: vi.fn() };
    });
    Object.assign(document, { startViewTransition: start });
    return start;
  }

  it('fades the page over where the browser can; a fade cut short by the next choice is no error', async () => {
    const start = fading();
    render(<ThemeSwitcher initial="classic" />);
    const user = userEvent.setup();
    await user.click(radio('Dark'));
    await user.click(radio('Light'));
    expect(start).toHaveBeenCalledTimes(2);
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(document.cookie).toContain('theme=light');
    expect(radio('Light')).toBeChecked();
  });

  it('marks the choice and saves it at once; a browser too busy to fade changes the page without it', async () => {
    // It pictures the old page before it changes anything, and that can take seconds on a slow computer.
    Object.assign(document, { startViewTransition: vi.fn((change: () => void) => ({ ready: new Promise(() => {}), skipTransition: change })) });
    render(<ThemeSwitcher initial="classic" />);
    await userEvent.click(radio('Dark'));
    expect(radio('Dark')).toBeChecked();
    expect(document.cookie).toContain('theme=dark');
    await waitFor(() => expect(document.documentElement.dataset['theme']).toBe('dark'), { timeout: 400 });
  });

  it('changes without the fade for people who asked for less motion', async () => {
    const start = fading();
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }));
    render(<ThemeSwitcher initial="classic" />);
    await userEvent.click(radio('Dark'));
    expect(start).not.toHaveBeenCalled();
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });
});
