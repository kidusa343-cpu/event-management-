import { NextResponse, type NextRequest } from 'next/server';
import { API_PREFIX, HEADERS } from '@event-platform/shared';
import { visitorHeaders } from './lib/visitor';

/** Builds a strict, nonce-based Content-Security-Policy. Exported for unit testing. */
export function buildCsp(nonce: string, isDev: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' ${isDev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    // No inline style attributes at all: images use the CSS-positioned <Picture> component instead of
    // next/image, and dynamic presentation uses data-* attributes + stylesheet rules (security.md §5).
    // (Development keeps 'unsafe-inline' for the Next.js dev overlay, like style-src above.)
    `style-src-attr ${isDev ? "'unsafe-inline'" : "'none'"}`,
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self'${isDev ? ' ws: wss:' : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** A browser's API call on its way through next.config's rewrite: say whose it is, and drop what the browser says about that. */
function forwardToApi(request: NextRequest): NextResponse {
  const headers = new Headers(request.headers);
  headers.delete(HEADERS.webKey);
  headers.delete(HEADERS.clientAddress);
  for (const [name, value] of Object.entries(visitorHeaders(request.headers.get('x-forwarded-for')))) headers.set(name, value);
  return NextResponse.next({ request: { headers } });
}

/** Per-request CSP nonce. Next.js reads the nonce from the request CSP header and applies it to its scripts. */
export function proxy(request: NextRequest): NextResponse {
  if (request.nextUrl.pathname.startsWith(`${API_PREFIX}/`)) return forwardToApi(request);
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce, process.env.NODE_ENV !== 'production');
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: [
    { source: '/api/:path*' },
    {
      source: '/((?!api|_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
