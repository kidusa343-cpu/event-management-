import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import type { Request, RequestHandler } from 'express';
import { Errors } from '../lib/errors.js';

/** One key per IPv4 address, and per network for IPv6 (one connection usually owns a whole /56). */
const addressKey = (req: Request) => `address:${ipKeyGenerator(req.clientAddress)}`;
/** Someone with a valid session is counted by account, wherever they are; everyone else by address. */
const visitorKey = (req: Request) => (req.auth ? `user:${req.auth.user.id}` : addressKey(req));

export interface RateLimitOptions {
  windowMs: number;
  limit: number;
  /** What the limit is counted by. */
  by: 'visitor' | 'address';
  /**
   * The limit for requests the web server makes for nobody in particular (its image optimiser), or whose
   * visitor it cannot name. Those share one address, so one visitor's allowance would be far too small.
   */
  sharedLimit?: number;
  /** Tell the client how much is left. Only one limiter per request should. */
  headers?: boolean;
}

/**
 * Fixed-window limiter. NOTE: the default in-memory store is per-process; a shared store (Redis) is
 * required before running more than one API instance.
 */
export function createRateLimiter({ windowMs, limit, by, sharedLimit = limit, headers = true }: RateLimitOptions): RequestHandler {
  return rateLimit({
    windowMs,
    limit: (req) => (req.sharedAddress && !(by === 'visitor' && req.auth) ? sharedLimit : limit),
    keyGenerator: by === 'visitor' ? visitorKey : addressKey,
    standardHeaders: headers ? 'draft-7' : false,
    legacyHeaders: false,
    handler: (_req, _res, next) => next(Errors.rateLimited()),
  });
}
