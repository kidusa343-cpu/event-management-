import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NextConfig } from 'next';

const repoRoot = resolve(import.meta.dirname, '..');
const rootEnv = resolve(repoRoot, '.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

/** Express API origin. Rewrites are resolved at BUILD time. */
const apiUrl = (process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000').replace(/\/$/, '');
const isProd = process.env.NODE_ENV === 'production';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  ...(isProd ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }] : []),
];

/** The browser tests build into a folder of their own: they must never replace the files of an app that is running. */
const testBuild = process.env.E2E_BUILD === '1';

const nextConfig: NextConfig = {
  ...(testBuild ? { distDir: '.next-e2e', typescript: { tsconfigPath: 'tsconfig.e2e.json' } } : {}),
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ['@event-platform/shared'],
  outputFileTracingRoot: repoRoot,
  turbopack: { root: repoRoot },
  images: {
    // The optimiser only serves the bundled photography and photos vendors uploaded (app/photos/[id]),
    // at the one quality <Picture> requests.
    qualities: [75],
    localPatterns: [{ pathname: '/venues/**', search: '' }, { pathname: '/vendors/**', search: '' }, { pathname: '/photos/**', search: '' }],
  },
  async rewrites() {
    // Same-origin API: the browser only ever talks to this origin, so session cookies stay first-party.
    return [{ source: '/api/:path*', destination: `${apiUrl}/api/:path*` }];
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
