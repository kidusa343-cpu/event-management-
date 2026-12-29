import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { Errors } from '../lib/errors.js';
/** One key per IPv4 address, and per network for IPv6 (one connection usually owns a whole /56). */
const addressKey = (req) => `address:${ipKeyGenerator(req.clientAddress)}`;
/** Someone with a valid session is counted by account, wherever they are; everyone else by address. */
const visitorKey = (req) => (req.auth ? `user:${req.auth.user.id}` : addressKey(req));
/**
 * Fixed-window limiter. NOTE: the default in-memory store is per-process; a shared store (Redis) is
 * required before running more than one API instance.
 */
export function createRateLimiter({ windowMs, limit, by, sharedLimit = limit, headers = true }) {
    return rateLimit({
        windowMs,
        limit: (req) => (req.sharedAddress && !(by === 'visitor' && req.auth) ? sharedLimit : limit),
        keyGenerator: by === 'visitor' ? visitorKey : addressKey,
        standardHeaders: headers ? 'draft-7' : false,
        legacyHeaders: false,
        handler: (_req, _res, next) => next(Errors.rateLimited()),
    });
}
//# sourceMappingURL=rate-limit.js.map