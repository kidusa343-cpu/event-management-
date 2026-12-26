import cors from 'cors';
import helmet from 'helmet';
import type { RequestHandler } from 'express';
import type { AppConfig } from '../config/env.js';
import { HEADERS } from '@event-platform/shared';

/** Security headers for a JSON-only API. */
export function securityHeaders(config: Pick<AppConfig, 'isProduction'>): RequestHandler {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    },
    strictTransportSecurity: config.isProduction
      ? { maxAge: 31_536_000, includeSubDomains: true }
      : false,
    referrerPolicy: { policy: 'no-referrer' },
    frameguard: { action: 'deny' },
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginResourcePolicy: { policy: 'same-site' },
  });
}

/** Explicit allow-list CORS; unknown origins receive no CORS headers. */
export function corsPolicy(config: Pick<AppConfig, 'corsOrigins'>): RequestHandler {
  const allowed = new Set(config.corsOrigins);
  return cors({
    origin: (origin, callback) => callback(null, origin === undefined || allowed.has(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', HEADERS.csrf, HEADERS.requestId, HEADERS.idempotencyKey],
    exposedHeaders: [HEADERS.requestId],
    maxAge: 600,
  });
}
