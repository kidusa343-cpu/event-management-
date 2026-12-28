import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginForm } from '@/components/LoginForm';
import { requestInit, sampleUser, stubFetch } from '../helpers';

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));

async function fill(email: string, password: string) {
  const user = userEvent.setup();
  if (email) await user.type(screen.getByLabelText('Email'), email);
  if (password) await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('AUTH-02 LoginForm', () => {
  beforeEach(() => {
    push.mockReset();
    refresh.mockReset();
  });

  it('validates fields client-side without calling the API', async () => {
    const fetchMock = stubFetch();
    render(<LoginForm />);
    await fill('not-an-email', '');
    expect(screen.getByText('Must be a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('submits normalized credentials and opens the venue marketplace', async () => {
    const fetchMock = stubFetch({ status: 200, body: { data: { user: sampleUser, csrfToken: 'c' } } });
    render(<LoginForm />);
    await fill('  Alice@Example.com', 'correct horse battery');
    expect(JSON.parse(String(requestInit(fetchMock).body))).toEqual({
      email: 'alice@example.com',
      password: 'correct horse battery',
    });
    expect(push).toHaveBeenCalledWith('/venues');
  });

  it('leads vendors to their dashboard, or back to the page they came from — never to another site', async () => {
    for (const [next, opened] of [[undefined, '/vendor/dashboard'], ['/vendor/bookings?show=new', '/vendor/bookings?show=new'], ['https://evil.example', '/vendor/dashboard'], ['//evil.example', '/vendor/dashboard']] as const) {
      stubFetch({ status: 200, body: { data: { user: sampleUser, csrfToken: 'c' } } });
      const { unmount } = render(<LoginForm next={next} home="/vendor/dashboard" />);
      await fill('alice@example.com', 'correct horse battery');
      expect(push).toHaveBeenLastCalledWith(opened);
      unmount();
    }
  });

  it('shows a generic message on invalid credentials and re-enables the button', async () => {
    stubFetch({
      status: 401,
      body: { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password', requestId: 'r' } },
    });
    render(<LoginForm />);
    await fill('alice@example.com', 'wrong password');
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
    expect(push).not.toHaveBeenCalled();
  });

  it('prevents duplicate submissions while a request is in flight', async () => {
    let resolveFetch: (r: Response) => void = () => undefined;
    const fetchMock = vi.fn(() => new Promise<Response>((r) => (resolveFetch = r)));
    vi.stubGlobal('fetch', fetchMock);
    render(<LoginForm />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), 'alice@example.com');
    await user.type(screen.getByLabelText('Password'), 'pw');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByRole('button', { name: 'Signing in…' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Signing in…' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolveFetch(new Response(JSON.stringify({ data: { user: sampleUser, csrfToken: 'c' } }), { status: 200 }));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/venues'));
  });

  it('returns to a safe same-site "next" path after sign-in, ignoring external targets', async () => {
    for (const [next, expected] of [['/venues/villa-serena', '/venues/villa-serena'], ['//evil.example', '/venues'], ['https://evil.example', '/venues'], ['/\\evil.example', '/venues']] as const) {
      push.mockReset();
      stubFetch({ status: 200, body: { data: { user: sampleUser, csrfToken: 'c' } } });
      const { unmount } = render(<LoginForm next={next} />);
      await fill('alice@example.com', 'correct horse battery');
      expect(push).toHaveBeenCalledWith(expected);
      unmount();
    }
  });

  it('has a password visibility toggle and a forgot-password link', () => {
    render(<LoginForm />);
    expect(screen.getByRole('button', { name: 'Show password' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute('href', '/forgot-password');
  });
});
