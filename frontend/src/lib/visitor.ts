import { HEADERS } from '@event-platform/shared';

/**
 * How this web server tells the API which visitor a request is for, so that the API can give every visitor
 * their own rate limit (backend/src/middleware/client-address.ts). Server only.
 *
 * - WEB_API_KEY proves to the API that the statement comes from this server. Unset (development): nothing is said.
 * - WEB_TRUSTED_PROXIES is the number of our own proxies or load balancers in front of this server. Each adds
 *   the address it saw to the end of X-Forwarded-For, so with N of them the visitor is the Nth from the end;
 *   anything further left was sent by the visitor and proves nothing. With 0 there is nobody to vouch for an
 *   address, so none is passed on.
 */
export function visitorHeaders(forwardedFor: string | null): Record<string, string> {
  const key = process.env.WEB_API_KEY;
  if (!key) return {};
  const proxies = Number(process.env.WEB_TRUSTED_PROXIES);
  const seen = (forwardedFor ?? '').split(',').map((address) => address.trim());
  const address = Number.isInteger(proxies) && proxies > 0 ? seen[seen.length - proxies] : undefined;
  return { [HEADERS.webKey]: key, ...(address ? { [HEADERS.clientAddress]: address } : {}) };
}
