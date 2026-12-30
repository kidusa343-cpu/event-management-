import { Cormorant_Garamond, Inter } from 'next/font/google';

// Self-hosted at build time by next/font (no runtime requests to third parties; CSP font-src 'self').
const display = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '500', '600', '700'], style: ['normal', 'italic'], variable: '--font-display', display: 'swap' });
const body = Inter({ subsets: ['latin'], variable: '--font-body', display: 'swap' });

export const fontVariables = `${display.variable} ${body.variable}`;
