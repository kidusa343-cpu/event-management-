import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleUser, stubFetch } from '../helpers';

const nav = { refresh: vi.fn() };
vi.mock('next/headers', () => ({ headers: async () => new Headers(), cookies: async () => ({ get: (name: string) => ({ name, value: 'opaque-session' }) }) }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); },
  useRouter: () => nav,
}));

const { requireUser } = await import('@/lib/require-user');
const { LoadError } = await import('@/components/LoadError');

describe('SES-UI a failed request never signs a customer out', () => {
  beforeEach(() => nav.refresh.mockClear());

  it('SES-UI-01 returns the signed-in user', async () => {
    stubFetch({ status: 200, body: { data: sampleUser } });
    expect(await requireUser('/planning')).toEqual(sampleUser);
  });

  it('SES-UI-02 sends only signed-out people to sign in, and back afterwards', async () => {
    stubFetch({ status: 401, body: {} });
    await expect(requireUser('/planning/abc')).rejects.toThrow('REDIRECT /login?next=%2Fplanning%2Fabc');
  });

  it.each([429, 500, 503])('SES-UI-03 a %i from the API is an error to retry, not a sign-out', async (status) => {
    stubFetch({ status, body: {} });
    await expect(requireUser('/planning')).rejects.toMatchObject({ status });
  });

  it('SES-UI-04 the error page asks the server again', () => {
    const reset = vi.fn();
    render(<LoadError reset={reset} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Anything already saved is safe');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(nav.refresh).toHaveBeenCalledOnce();
    expect(reset).toHaveBeenCalledOnce();
  });
});
