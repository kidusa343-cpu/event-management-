import { expect, it, vi } from 'vitest';

/**
 * The content policy forbids generated code (`new Function`). The form library would try it once on every page
 * with a form, and Firefox reports the refusal as an error each time; so in the browser it is told not to try.
 */
it('SEC-CSP-05 checking a form never tries to run generated code', async () => {
  const generated = vi.fn();
  vi.stubGlobal('Function', class { constructor() { generated(); throw new EvalError('blocked by the content policy'); } });
  await import('@/instrumentation-client');
  const { loginRequestSchema } = await import('@event-platform/shared');
  expect(loginRequestSchema.safeParse({ email: 'a@b.co', password: 'p' }).success).toBe(true);
  expect(loginRequestSchema.safeParse({ email: '' }).success).toBe(false);
  expect(generated).not.toHaveBeenCalled();
});
