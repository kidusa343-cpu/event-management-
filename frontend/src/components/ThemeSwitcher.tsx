'use client';

import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { applyTheme, parseTheme, THEME_LABELS, THEMES, type Theme } from '@/lib/theme';

/** A diamond like the one beside the platform's name, a moon and a sun. The chosen one is filled in. */
const ICONS: Record<Theme, ReactNode> = {
  classic: <path className="theme-switcher__shape" d="M12 3.6 20.4 12 12 20.4 3.6 12 12 3.6Z" />,
  dark: <path className="theme-switcher__shape" d="M20 14.2A8.4 8.4 0 0 1 9.8 4a8.4 8.4 0 1 0 10.2 10.2Z" />,
  light: (
    <>
      <circle className="theme-switcher__shape" cx="12" cy="12" r="4.1" />
      <path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5 7 7M17 17l1.5 1.5M18.5 5.5 17 7M7 17l-1.5 1.5" />
    </>
  ),
};

const themeOnPage = () => document.documentElement.dataset['theme'];
const never = () => () => {};

/** Classic / Dark / Light as icons. The server renders the persisted mode, so there is no flash on load. */
export function ThemeSwitcher({ initial }: { initial: Theme }) {
  // The page knows the mode better than `initial` does, which dates from when the server made this part of it.
  const onPage = useSyncExternalStore(never, themeOnPage, () => undefined);
  const [chosen, setChosen] = useState<Theme | null>(null);
  const theme = chosen ?? (onPage ? parseTheme(onPage) : initial);

  function choose(next: Theme) {
    setChosen(next);
    applyTheme(next);
  }

  return (
    <fieldset className="theme-switcher">
      <legend className="visually-hidden">Appearance</legend>
      <div role="radiogroup" aria-label="Appearance" className="theme-switcher__options">
        {THEMES.map((t) => (
          <label key={t} className="theme-switcher__option" data-active={theme === t} title={THEME_LABELS[t]}>
            <input type="radio" name="theme" value={t} checked={theme === t} onChange={() => choose(t)} className="visually-hidden" />
            <svg viewBox="0 0 24 24" className="theme-switcher__icon" aria-hidden="true" focusable="false">{ICONS[t]}</svg>
            <span className="visually-hidden">{THEME_LABELS[t]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
