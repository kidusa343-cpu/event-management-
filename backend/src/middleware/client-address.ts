import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { RequestHandler } from 'express';
import { HEADERS } from '@event-platform/shared';
import type { AppConfig } from '../config/env.js';
import type { Logger } from '../lib/logger.js';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** An IPv4 address written as IPv6 (`::ffff:203.0.113.7`) is that IPv4 address. */
const plain = (address: string) => (/^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(address) ? address.slice(7) : address);

/**
 * Works out who a request comes from. Visitors reach the API through the web server, so the connection's
 * own address is the web server's for all of them. The web server therefore names the visitor's address,
 * and proves with a shared key (WEB_API_KEY) that it is the one saying so. Without the right key the
 * address is ignored: nobody can pass for someone else by sending a header.
 *
 * In production the log says once what the web server's settings lack. Nothing else would show it: the site
 * works, until many visitors at once use up the one allowance they then share.
 */
export function clientAddress(config: Pick<AppConfig, 'webApiKey' | 'isProduction'>, logger: Logger): RequestHandler {
  const expected = config.webApiKey === null ? null : digest(config.webApiKey);
  const said = new Set<string>();
  const warnOnce = (message: string) => {
    if (!config.isProduction || said.has(message)) return;
    said.add(message);
    logger.warn(message);
  };
  return (req, _res, next) => {
    const key = req.get(HEADERS.webKey);
    const viaWeb = expected !== null && key !== undefined && timingSafeEqual(digest(key), expected);
    const named = viaWeb ? req.get(HEADERS.clientAddress) : undefined;
    const known = named !== undefined && isIP(named) !== 0;
    req.clientAddress = plain(known ? named : (req.ip ?? ''));
    req.sharedAddress = viaWeb && named === undefined;
    if (!viaWeb) {
      warnOnce('A request came without the web server’s key, so its visitor is not told apart from others: set the same WEB_API_KEY on the web server and the API, and let nobody else reach the API');
    } else if (req.sharedAddress && !req.path.startsWith('/photos/')) {
      warnOnce('The web server does not say which visitor its requests are for, so guests share one allowance: set WEB_TRUSTED_PROXIES on the web server');
    }
    next();
  };
}
