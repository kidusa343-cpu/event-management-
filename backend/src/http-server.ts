import { createServer, type RequestListener, type Server } from 'node:http';

/**
 * The API's HTTP server. It hangs up on connections nobody uses for a while, and announces after how long.
 *
 * A browser's calls reach it through the website's rewrite (frontend/next.config.ts), whose pool of open connections
 * takes no notice of that announcement: a call it sends just as the API hangs up is lost, and the customer's save
 * fails. The one thing the pool does heed is an announcement too short to use a connection again, so that is what
 * those calls get: each has a connection of its own. The website's own page requests (fetch) let go in time by
 * themselves and keep sharing theirs.
 */
export function createHttpServer(app: RequestListener): Server {
  const server = createServer((req, res) => {
    if (req.headers['x-forwarded-host'] !== undefined) res.setHeader('Keep-Alive', 'timeout=1');
    app(req, res);
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  return server;
}
