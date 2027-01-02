import { Bodoni_Moda, Cinzel, Italiana, Jost, Pinyon_Script } from 'next/font/google';

/*
 * The lettering of the invitations. Self-hosted at build time like the site's own type (lib/fonts.ts), never
 * preloaded: a browser only fetches the one or two faces the invitation on the screen is set in.
 * Names in Ethiopic script fall back to the reader's own Ethiopic type (styles/invitation.css).
 */
const script = Pinyon_Script({ subsets: ['latin'], weight: '400', variable: '--font-inv-script', display: 'swap', preload: false });
const roman = Italiana({ subsets: ['latin'], weight: '400', variable: '--font-inv-roman', display: 'swap', preload: false });
const didone = Bodoni_Moda({ subsets: ['latin'], weight: ['400'], style: ['normal', 'italic'], variable: '--font-inv-didone', display: 'swap', preload: false });
const engraved = Cinzel({ subsets: ['latin'], weight: ['400'], variable: '--font-inv-engraved', display: 'swap', preload: false });
const modern = Jost({ subsets: ['latin'], weight: ['300', '400'], variable: '--font-inv-modern', display: 'swap', preload: false });

export const invitationFonts = [script, roman, didone, engraved, modern].map((f) => f.variable).join(' ');
