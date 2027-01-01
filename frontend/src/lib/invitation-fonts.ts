import { Archivo, Bagel_Fat_One, Big_Shoulders, Cinzel, Italiana, Limelight, Pinyon_Script, Young_Serif } from 'next/font/google';

/*
 * The lettering of the invitations. Self-hosted at build time like the site's own type (lib/fonts.ts), never
 * preloaded: a browser only fetches the one or two faces the invitation on the screen is set in.
 * Names in Ethiopic script fall back to the reader's own Ethiopic type (styles/invitation.css).
 */
const script = Pinyon_Script({ subsets: ['latin'], weight: '400', variable: '--font-inv-script', display: 'swap', preload: false });
const roman = Italiana({ subsets: ['latin'], weight: '400', variable: '--font-inv-roman', display: 'swap', preload: false });
const round = Bagel_Fat_One({ subsets: ['latin'], weight: '400', variable: '--font-inv-round', display: 'swap', preload: false });
const poster = Big_Shoulders({ subsets: ['latin'], weight: ['600', '900'], variable: '--font-inv-poster', display: 'swap', preload: false, adjustFontFallback: false });
const grotesk = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-inv-grotesk', display: 'swap', preload: false });
const slab = Young_Serif({ subsets: ['latin'], weight: '400', variable: '--font-inv-slab', display: 'swap', preload: false });
const engraved = Cinzel({ subsets: ['latin'], weight: ['400', '600'], variable: '--font-inv-engraved', display: 'swap', preload: false });
const deco = Limelight({ subsets: ['latin'], weight: '400', variable: '--font-inv-deco', display: 'swap', preload: false });

export const invitationFonts = [script, roman, round, poster, grotesk, slab, engraved, deco].map((f) => f.variable).join(' ');
