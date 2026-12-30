import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RegisterForm } from '@/components/RegisterForm';
import { requestInit, requestUrl, sampleUser, stubFetch } from '../helpers';

const nav = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => nav }));
beforeEach(() => vi.clearAllMocks());

async function submit(values: { name?: string; email?: string; password?: string }) {
  const user = userEvent.setup();
  if (values.name) await user.type(screen.getByLabelText('Name'), values.name);
  if (values.email) await user.type(screen.getByLabelText('Email'), values.email);
  if (values.password) await user.type(screen.getByLabelText(/^Password/), values.password);
  await user.click(screen.getByRole('button', { name: 'Create account' }));
}

describe('AUTH-01 RegisterForm', () => {
  it('enforces the shared password policy boundary (11 chars rejected)', async () => {
    const fetchMock = stubFetch();
    render(<RegisterForm />);
    await submit({ name: 'Alice', email: 'alice@example.com', password: 'x'.repeat(11) });
    expect(screen.getByText('Password must be at least 12 characters')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('requires a name', async () => {
    stubFetch();
    render(<RegisterForm />);
    await submit({ email: 'alice@example.com', password: 'x'.repeat(12) });
    expect(screen.getByText('Display name is required')).toBeInTheDocument();
  });

  it('shows a neutral confirmation after 202 (no account enumeration in UI)', async () => {
    const fetchMock = stubFetch({ status: 202, body: { data: { message: 'ok' } } });
    render(<RegisterForm />);
    await submit({ name: 'Alice', email: 'alice@example.com', password: 'x'.repeat(12) });
    expect(await screen.findByRole('status')).toHaveTextContent('If the details are valid');
    expect(JSON.parse(String(requestInit(fetchMock).body))).toEqual({
      displayName: 'Alice',
      email: 'alice@example.com',
      password: 'x'.repeat(12),
    });
  });

  const vendor = { signIn: '/vendor/login', next: '/vendor/setup' };

  it('VP-02 signs a new vendor in and takes them straight on, with nothing to confirm', async () => {
    const fetchMock = stubFetch({ status: 202, body: { data: { message: 'ok' } } }, { status: 200, body: { data: { user: sampleUser, csrfToken: 'c' } } });
    render(<RegisterForm business={vendor} />);
    await submit({ name: 'Alice', email: 'alice@example.com', password: 'x'.repeat(12) });
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/vendor/setup'));
    expect(nav.refresh).toHaveBeenCalledOnce();
    expect([requestUrl(fetchMock, 0), requestUrl(fetchMock, 1)]).toEqual(['/api/v1/auth/register', '/api/v1/auth/login']);
    expect(JSON.parse(String(requestInit(fetchMock, 0).body))).toEqual({ displayName: 'Alice', email: 'alice@example.com', password: 'x'.repeat(12), forBusiness: true });
    expect(JSON.parse(String(requestInit(fetchMock, 1).body))).toEqual({ email: 'alice@example.com', password: 'x'.repeat(12) });
    expect(screen.queryByText(/email with a link/)).toBeNull();
    // The button stays busy until the next page is there, so nothing is sent twice.
    expect(screen.getByRole('button', { name: 'Creating account…' })).toBeDisabled();
  });

  it('VP-02 an address that has an account already is asked to sign in with its own password', async () => {
    stubFetch({ status: 202, body: { data: { message: 'ok' } } }, { status: 401, body: { error: { code: 'INVALID_CREDENTIALS', message: 'x', requestId: 'r' } } });
    render(<RegisterForm business={vendor} />);
    await submit({ name: 'Alice', email: 'alice@example.com', password: 'x'.repeat(12) });
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not sign you in. If this email already has an account, use the password you chose for it.');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/vendor/login');
    expect(screen.getByRole('link', { name: 'reset your password' })).toHaveAttribute('href', '/forgot-password');
    expect(nav.replace).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Create account' })).toBeEnabled();
  });

  it('VP-02 the account exists but signing in failed for another reason: the vendor can sign in themselves', async () => {
    stubFetch({ status: 202, body: { data: { message: 'ok' } } }, { status: 429, body: { error: { code: 'RATE_LIMITED', message: 'x', requestId: 'r' } } });
    render(<RegisterForm business={vendor} />);
    await submit({ name: 'Alice', email: 'alice@example.com', password: 'x'.repeat(12) });
    expect(await screen.findByRole('alert')).toHaveTextContent('Your account is ready, but we could not sign you in just now.');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/vendor/login');
  });

  it('EMAIL-OFF-06 without email a new customer is signed in and taken on; no mail is promised', async () => {
    const fetchMock = stubFetch({ status: 202, body: { data: { message: 'ok' } } }, { status: 200, body: { data: { user: sampleUser, csrfToken: 'c' } } });
    render(<RegisterForm customer={{ signIn: '/login', next: '/venues' }} />);
    await submit({ name: 'Alice', email: 'alice@example.com', password: 'x'.repeat(12) });
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/venues'));
    expect(JSON.parse(String(requestInit(fetchMock, 0).body))).toEqual({ displayName: 'Alice', email: 'alice@example.com', password: 'x'.repeat(12) });
    expect(requestUrl(fetchMock, 1)).toBe('/api/v1/auth/login');
    expect(screen.queryByText(/email with a link/)).toBeNull();
  });

  it('EMAIL-OFF-06 without email a customer whose address is taken is told so in words', async () => {
    stubFetch({ status: 202, body: { data: { message: 'ok' } } }, { status: 401, body: { error: { code: 'INVALID_CREDENTIALS', message: 'x', requestId: 'r' } } });
    render(<RegisterForm customer={{ signIn: '/login', next: '/venues' }} />);
    await submit({ name: 'Alice', email: 'alice@example.com', password: 'x'.repeat(12) });
    expect(await screen.findByRole('alert')).toHaveTextContent('If this email already has an account, use the password you chose for it.');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it('maps server validation details onto fields', async () => {
    stubFetch({
      status: 400,
      body: {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          requestId: 'r',
          details: [{ path: 'email', message: 'Email rejected by server' }],
        },
      },
    });
    render(<RegisterForm />);
    await submit({ name: 'Alice', email: 'alice@example.com', password: 'x'.repeat(12) });
    expect(await screen.findByText('Email rejected by server')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Please check the highlighted fields.');
    expect(screen.getByRole('button', { name: 'Create account' })).toBeEnabled();
  });
});
