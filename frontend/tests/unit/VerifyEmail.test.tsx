import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { VerifyEmail } from '@/components/VerifyEmail';
import { requestInit, stubFetch } from '../helpers';

const TOKEN = 'A'.repeat(43);

describe('AUTH-05 VerifyEmail', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('redeems the fragment token and removes it from the URL', async () => {
    window.history.replaceState(null, '', `/verify-email#token=${TOKEN}`);
    const fetchMock = stubFetch({ status: 200, body: { data: { message: 'Email verified' } } });
    render(<VerifyEmail />);
    expect(await screen.findByText('Your email address is verified.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start planning' })).toHaveAttribute('href', '/explore');
    expect(screen.getByRole('link', { name: 'Set up my business' })).toHaveAttribute('href', '/vendor/setup');
    expect(JSON.parse(String(requestInit(fetchMock).body))).toEqual({ token: TOKEN });
    expect(window.location.hash).toBe('');
  });

  it('rejects malformed tokens without calling the API', async () => {
    window.history.replaceState(null, '', '/verify-email#token=short');
    const fetchMock = stubFetch();
    render(<VerifyEmail />);
    expect(await screen.findByRole('alert')).toHaveTextContent('This link is invalid or has expired.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the server rejection for expired tokens', async () => {
    window.history.replaceState(null, '', `/verify-email#token=${TOKEN}`);
    stubFetch({
      status: 400,
      body: { error: { code: 'INVALID_OR_EXPIRED_TOKEN', message: 'x', requestId: 'r' } },
    });
    render(<VerifyEmail />);
    expect(await screen.findByRole('alert')).toHaveTextContent('This link is invalid or has expired.');
  });
});
