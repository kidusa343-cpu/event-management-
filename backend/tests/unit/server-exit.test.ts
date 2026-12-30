import { fork, type ChildProcess } from 'node:child_process';
import { createServer, type AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

/**
 * Whatever keeps the API running (systemd, Docker, a hosting platform) decides by the exit code whether to
 * start it again: with "restart on failure", a crash that ends in 0 leaves the site down.
 */
let api: ChildProcess | undefined;

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((ready) => { probe.listen(0, '127.0.0.1', ready); });
  const { port } = probe.address() as AddressInfo;
  await new Promise((done) => { probe.close(done); });
  return port;
}

/** The real server.ts. A message makes it fail the way a forgotten `await` would. No database is needed to start. */
async function startApi(): Promise<ChildProcess> {
  const crashOnMessage = `data:text/javascript,process.once('message',()=>{Promise.reject(new Error('crash'))})`;
  api = fork(resolve(import.meta.dirname, '../../src/server.ts'), [], {
    cwd: resolve(import.meta.dirname, '../..'),
    execArgv: ['--import', 'tsx', '--import', crashOnMessage],
    env: { ...process.env, NODE_ENV: 'test', LOG_LEVEL: 'info', API_HOST: '127.0.0.1', API_PORT: String(await freePort()), DATABASE_URL: 'postgresql://nobody:nothing@127.0.0.1:1/none' },
    stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
  });
  await new Promise<void>((ready, failed) => {
    api!.stdout!.on('data', (text: Buffer) => { if (text.toString().includes('API listening')) ready(); });
    api!.once('exit', (code) => failed(new Error(`the API ended before it listened (${code})`)));
  });
  return api;
}
const exitCode = (child: ChildProcess) => new Promise<number | null>((done) => { child.once('exit', done); });

describe('OPS-EXIT how the API ends', () => {
  afterEach(() => { api?.kill('SIGKILL'); });

  it('OPS-EXIT-01 a crash ends in failure, so that it is started again', async () => {
    const child = await startApi();
    const ended = exitCode(child);
    child.send('crash');
    expect(await ended).toBe(1);
  }, 60_000);

  it('OPS-EXIT-02 being asked to stop is not a failure', async () => {
    const child = await startApi();
    const ended = exitCode(child);
    child.kill('SIGTERM');
    expect(await ended).toBe(0);
  }, 60_000);
});
