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
 * Where the browser can, the whole page fades over in one short step; otherwise it changes at once.
 */
export function applyTheme(theme: Theme, doc: Document = document): void {
  const root = doc.documentElement;
  const show = () => { root.dataset['theme'] = theme; };
  const lessMotion = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (doc.startViewTransition && !lessMotion) {
    const fade = doc.startViewTransition(show);
    // A next choice cuts this fade short, and a hidden page has none: the mode is applied all the same.
    fade.ready.catch(() => {});
    // It begins once the browser has a picture of the page. If that takes long, the mode does not wait for it.
    setTimeout(() => { if (root.dataset['theme'] !== theme) fade.skipTransition(); }, 150);
  } else {
    show();
  }
  doc.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
  try {
    doc.defaultView?.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage can be unavailable (private mode / disabled); the cookie still persists the choice.
  }
}
