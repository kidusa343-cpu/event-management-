'use client';

import { useState } from 'react';
import { applyTheme, THEME_LABELS, THEMES, type Theme } from '@/lib/theme';

/** Classic / Dark / Light. The server renders the persisted mode, so there is no flash on load. */
export function ThemeSwitcher({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState<Theme>(initial);

  function choose(next: Theme) {
    setTheme(next);
    applyTheme(next);
  }

  return (
    <fieldset className="theme-switcher">
      <legend className="visually-hidden">Appearance</legend>
      <div role="radiogroup" aria-label="Appearance" className="theme-switcher__options">
        {THEMES.map((t) => (
          <label key={t} className="theme-switcher__option" data-active={theme === t}>
            <input type="radio" name="theme" value={t} checked={theme === t} onChange={() => choose(t)} className="visually-hidden" />
            <span className={`theme-swatch theme-swatch--${t}`} aria-hidden="true" />
            <span>{THEME_LABELS[t]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
