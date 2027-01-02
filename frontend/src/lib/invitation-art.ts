import type { InvitationKind } from '@event-platform/shared';

/** How a design is dressed beyond its picture (public/invitations) and its colours (styles/invitation.css). */
export interface InvitationLook {
  /** The wax it is sealed with: public/invitations/seal-….webp. */
  seal: 'gold' | 'wine' | 'ink' | 'pearl' | 'green';
  /** The one thing that moves in the picture: a shadow of leaves, drifting haze, candlelight or a glint. */
  light?: 'leaves' | 'haze' | 'glow' | 'glint';
  /** The picture is a frame that is never cut: it fills the middle three quarters of its file, and its ground goes on around it. */
  framed?: true;
}

export const LOOKS: Readonly<Record<string, InvitationLook>> = {
  'cathedral-veil': { seal: 'gold', light: 'leaves' },
  'garden-vows': { seal: 'pearl', light: 'leaves' },
  'moonlit-waltz': { seal: 'pearl', light: 'haze' },
  'gilded-wreath': { seal: 'gold', light: 'glint', framed: true },
  'the-ring': { seal: 'pearl', light: 'glint' },
  'first-toast': { seal: 'wine', light: 'glow' },
  'two-trees': { seal: 'green', light: 'haze' },
  'table-for-two': { seal: 'gold', light: 'glow' },
  'make-a-wish': { seal: 'gold', light: 'glow' },
  'balloon-lift': { seal: 'gold', light: 'leaves' },
  'caps-in-the-air': { seal: 'gold', light: 'glint' },
  'laurel-seal': { seal: 'gold', light: 'leaves', framed: true },
  'main-stage': { seal: 'gold', light: 'haze' },
  'on-the-record': { seal: 'gold', light: 'glint' },
  atrium: { seal: 'ink', light: 'leaves' },
  keynote: { seal: 'gold' },
  'long-table': { seal: 'green', light: 'glow' },
  'coffee-ceremony': { seal: 'gold', light: 'leaves' },
  'mirror-ball': { seal: 'pearl', light: 'glint' },
  'cocktail-hour': { seal: 'gold', light: 'glint' },
  'boarding-pass': { seal: 'pearl', light: 'haze' },
  'high-country': { seal: 'green', light: 'haze' },
  'paper-lanterns': { seal: 'gold', light: 'glow' },
  'silk-ribbon': { seal: 'gold', light: 'leaves' },
};

export const lookOf = (design: string): InvitationLook => LOOKS[design] ?? { seal: 'gold' };

/** A design's picture, 480 or 1200 pixels wide, or the few blurred pixels that stand for it behind other things. */
export const pictureOf = (design: string, size: 480 | 1200 | 'blur'): string => `/invitations/${design}-${size}.webp`;

const WITH_DOORS: ReadonlySet<InvitationKind> = new Set(['CONCERT', 'CORPORATE', 'PARTY', 'TRIP']);

/** An evening out, a company and a journey open like a pair of doors; everything closer to the heart comes in an envelope. */
export const openingOf = (kind: InvitationKind): 'doors' | 'envelope' => (WITH_DOORS.has(kind) ? 'doors' : 'envelope');

/** What stands between two names, in the languages invitations are written in. Arabic and Chinese put it right against the next name. */
const BETWEEN_NAMES = /\s*(?:[&+]|እና)\s*|\s+(?:and|und|et|y|e|og|och|ve|и|और)\s+|\s+و\s*|(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[与與和と](?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/iu;

/** The initials a title stands for: “Selam & Dawit’s wedding” → S and D; otherwise its first letter. */
export function initialsOf(title: string): [string, string | null] {
  const first = (s: string | undefined) => [...(s?.trim().match(/[\p{L}\p{N}]/u)?.[0] ?? '')][0]?.toUpperCase() ?? null;
  let [a, b] = title.split(BETWEEN_NAMES);
  // Amharic puts “of” in front of both names: “የሰላም እና የዳዊት ሠርግ”.
  if (a?.startsWith('የ') && b?.startsWith('የ')) [a, b] = [a.slice(1), b.slice(1)];
  return [first(a) ?? '♥', first(b)];
}
