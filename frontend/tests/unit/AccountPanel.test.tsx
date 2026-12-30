import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AccountPanel } from '@/components/AccountPanel';
import { requestUrl, sampleUser, stubFetch } from '../helpers';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const unauthenticated = {
  status: 401,
  body: { error: { code: 'UNAUTHENTICATED', message: 'Authentication required', requestId: 'r' } },
};

describe('AUTH-04 AccountPanel', () => {
  it('prompts anonymous visitors to sign in', async () => {
    stubFetch(unauthenticated);
    render(<AccountPanel />);
    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });

  it('shows user details and verification state', async () => {
    stubFetch({ status: 200, body: { data: sampleUser } });
    render(<AccountPanel />);
    expect(await screen.findByRole('heading', { name: 'Signed in as Alice' })).toBeInTheDocument();
    expect(screen.getByText('alice@example.com')).toBeInTheDocument();
    expect(screen.getByText('No')).toBeInTheDocument();
  });

  it('hides resend for verified users', async () => {
    stubFetch({ status: 200, body: { data: { ...sampleUser, emailVerified: true } } });
    render(<AccountPanel />);
    await screen.findByRole('heading', { name: 'Signed in as Alice' });
    expect(screen.queryByRole('button', { name: 'Resend verification email' })).not.toBeInTheDocument();
  });

  it('EMAIL-OFF-07 without email the account page does not speak of confirming an address', async () => {
    stubFetch({ status: 200, body: { data: sampleUser } });
    render(<AccountPanel emailOff />);
    expect(await screen.findByText('alice@example.com')).toBeInTheDocument();
    expect(screen.queryByText('Email verified')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Resend verification email' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('resends verification email', async () => {
    const fetchMock = stubFetch(
      { status: 200, body: { data: sampleUser } },
      { status: 202, body: { data: { message: 'ok' } } },
    );
    render(<AccountPanel />);
    await userEvent.click(await screen.findByRole('button', { name: 'Resend verification email' }));
    expect(await screen.findByText('Verification email sent.')).toBeInTheDocument();
    expect(requestUrl(fetchMock, 1)).toBe('/api/v1/auth/email/resend');
  });

  it('signs out and returns to anonymous state', async () => {
    const fetchMock = stubFetch({ status: 200, body: { data: sampleUser } }, { status: 204 });
    render(<AccountPanel />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(/You are not signed in/)).toBeInTheDocument();
    expect(requestUrl(fetchMock, 1)).toBe('/api/v1/auth/logout');
  });

  it('surfaces sign-out failures without losing the session view', async () => {
    stubFetch(
      { status: 200, body: { data: sampleUser } },
      { status: 403, body: { error: { code: 'CSRF_FAILED', message: 'CSRF validation failed', requestId: 'r' } } },
    );
    render(<AccountPanel />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText('Something went wrong. Please try again.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Signed in as Alice' })).toBeInTheDocument();
  });

  it('shows an error for non-401 failures', async () => {
    stubFetch({ status: 500, body: { error: { code: 'INTERNAL_ERROR', message: 'x', requestId: 'r' } } });
    render(<AccountPanel />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
  });
});
