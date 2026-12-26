import { rateLimit } from 'express-rate-limit';
import type { RequestHandler } from 'express';
import { Errors } from '../lib/errors.js';

/**
 * Fixed-window per-IP limiter. NOTE: the default in-memory store is per-process;
 * a shared store (Redis) is required before running more than one API instance.
 */
export function createRateLimiter(options: { windowMs: number; limit: number }): RequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(Errors.rateLimited()),
  });
}
