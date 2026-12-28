import { test as base } from '@playwright/test';

/**
 * The API allows a fixed number of requests per minute and address (300; security.md §4), and here every
 * page, image and call of every test comes from one address. On a fast machine a few busy tests in a row
 * use that up, and the next one is answered 429. The limit is what customers get, so it stays: a test
 * that would start with too little left waits for the next minute instead.
 */
const NEEDED = 200;
const WINDOW_SECONDS = 60;

async function allowance(baseURL: string): Promise<{ remaining: number; reset: number }> {
  const response = await fetch(`${baseURL}/api/v1/venues?limit=1`);
  const header = response.headers.get('ratelimit') ?? '';
  const read = (name: string) => Number(new RegExp(`${name}=(\\d+)`).exec(header)?.[1] ?? Number.NaN);
  const [remaining, reset] = [read('remaining'), read('reset')];
  if (Number.isNaN(remaining) || Number.isNaN(reset)) throw new Error(`The API did not say how many requests are left (RateLimit: "${header}")`);
  return { remaining, reset };
}

export const test = base.extend<{ enoughRequests: void }>({
  enoughRequests: [
    async ({ baseURL }, run) => {
      const { remaining, reset } = await allowance(baseURL!);
      if (remaining < NEEDED) await new Promise((done) => setTimeout(done, (reset + 1) * 1000));
      await run();
    },
    { auto: true, timeout: (WINDOW_SECONDS + 30) * 1000 },
  ],
});
