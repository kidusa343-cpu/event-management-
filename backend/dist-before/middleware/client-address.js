import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { HEADERS } from '@event-platform/shared';
const digest = (value) => createHash('sha256').update(value).digest();
/** An IPv4 address written as IPv6 (`::ffff:203.0.113.7`) is that IPv4 address. */
const plain = (address) => (/^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(address) ? address.slice(7) : address);
/**
 * Works out who a request comes from. Visitors reach the API through the web server, so the connection's
 * own address is the web server's for all of them. The web server therefore names the visitor's address,
 * and proves with a shared key (WEB_API_KEY) that it is the one saying so. Without the right key the
 * address is ignored: nobody can pass for someone else by sending a header.
 */
export function clientAddress(config, logger) {
    const expected = config.webApiKey === null ? null : digest(config.webApiKey);
    let warned = false;
    return (req, _res, next) => {
        const key = req.get(HEADERS.webKey);
        const viaWeb = expected !== null && key !== undefined && timingSafeEqual(digest(key), expected);
        const named = viaWeb ? req.get(HEADERS.clientAddress) : undefined;
        const known = named !== undefined && isIP(named) !== 0;
        req.clientAddress = plain(known ? named : (req.ip ?? ''));
        req.sharedAddress = viaWeb && named === undefined;
        if (req.sharedAddress && config.isProduction && !warned && !(req.path.startsWith('/photos/'))) {
            warned = true;
            logger.warn('The web server does not say which visitor its requests are for, so guests share one allowance: set WEB_TRUSTED_PROXIES on the web server');
        }
        next();
    };
}
//# sourceMappingURL=client-address.js.map