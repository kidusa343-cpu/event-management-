import { createHash } from 'node:crypto';
import { test as base } from '@playwright/test';

/**
 * The API allows every visitor a fixed number of requests and sign-ins per minute (security.md §4), and here
 * the whole suite comes from one machine. In production a proxy tells the web server which address a request
 * came from; the tests do the same, with an address of its own for every test (from 198.18.0.0/15, which is set
 * aside for testing). So the limits stay exactly what customers get, and no test uses up another one's.
 */
function visitorAddress(test: string): string {
  const [a, b, c] = createHash('sha256').update(test).digest();
  return `198.${18 + (a! % 2)}.${b!}.${c!}`;
}

export const test = base.extend({
  extraHTTPHeaders: async ({ extraHTTPHeaders }, run, { testId, retry }) => {
    await run({ ...extraHTTPHeaders, 'X-Forwarded-For': visitorAddress(`${testId}-${retry}`) });
  },
});
