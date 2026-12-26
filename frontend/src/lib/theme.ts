/** Appearance modes. All three share one layout and typography; only the palette changes. */
export const THEMES = ['classic', 'dark', 'light'] as const;
export type Theme = (typeof THEMES)[number];

export const DEFAULT_THEME: Theme = 'classic';
export const THEME_COOKIE = 'theme';
export const THEME_STORAGE_KEY = 'event-platform:theme';

export const THEME_LABELS: Record<Theme, string> = {
  classic: 'Classic',
  dark: 'Dark',
  light: 'Light',
};

export function parseTheme(value: unknown): Theme {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value) ? (value as Theme) : DEFAULT_THEME;
}

/**
 * Applies and persists the mode. The cookie lets the server render the right `data-theme`
 * on the first byte (no flash); localStorage mirrors it for client-only reads.
 */
export function applyTheme(theme: Theme, doc: Document = document): void {
  doc.documentElement.dataset['theme'] = theme;
  doc.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
  try {
    doc.defaultView?.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage can be unavailable (private mode / disabled); the cookie still persists the choice.
  }
}
