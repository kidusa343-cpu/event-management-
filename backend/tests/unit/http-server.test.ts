import { Agent, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createHttpServer } from '../../src/http-server.js';

/**
 * The website passes a browser's calls on through a pool of open connections that never lets go of one by itself
 * (Next.js). If the API then drops a connection because nothing happened on it, a save sent at that very moment is lost.
 */
const websitePool = () => new Agent({ keepAlive: true, maxSockets: 256, maxFreeSockets: 64 });
const passedOn = { 'x-forwarded-host': 'events.example' };

let server: Server | undefined;
let connections = 0;

async function start(): Promise<number> {
  connections = 0;
  server = createHttpServer((_req, res) => { res.end('saved'); });
  server.on('connection', () => { connections += 1; });
  await new Promise<void>((ready) => { server!.listen(0, '127.0.0.1', ready); });
  return (server.address() as AddressInfo).port;
}

function save(port: number, agent: Agent, headers: Record<string, string>): Promise<string> {
  return new Promise((done) => {
    const call = request({ host: '127.0.0.1', port, agent, method: 'PATCH', headers }, (res) => {
      res.resume();
      res.on('end', () => done(`${res.statusCode}`));
    });
    call.on('error', (error: NodeJS.ErrnoException) => done(error.code ?? error.message));
    call.end('{}');
  });
}
const pause = (ms: number) => new Promise((done) => { setTimeout(done, ms); });

describe('NET-01 no save is lost between the website and the API', () => {
  afterEach(() => {
    server?.closeAllConnections();
    server?.close();
  });

  it('a save sent just as the API drops idle connections arrives', async () => {
    const port = await start();
    server!.keepAliveTimeout = 2_000; // Node hangs up a second later than it announces: after 3 s
    const pool = websitePool();
    expect(await save(port, pool, passedOn)).toBe('200');
    const quietSince = Date.now();
    // A busy moment around those 3 s makes both come due together, the API's hanging up first.
    setTimeout(() => { while (Date.now() - quietSince < 3_020); }, 2_980);
    await pause(3_010);
    expect(await save(port, pool, passedOn)).toBe('200');
    pool.destroy();
  });

  it('the website’s own page requests, which do let go in time, keep sharing connections', async () => {
    const port = await start();
    const pool = websitePool();
    for (let i = 0; i < 3; i += 1) expect(await save(port, pool, {})).toBe('200');
    expect(connections).toBe(1);
    pool.destroy();
  });
});
