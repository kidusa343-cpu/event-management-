import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ForgotPasswordForm } from '@/components/ForgotPasswordForm';
import { ResetPasswordForm } from '@/components/ResetPasswordForm';
import { requestInit, requestUrl, stubFetch } from '../helpers';

const TOKEN = 'a'.repeat(43);

describe('AUTH-UI-02 ForgotPasswordForm', () => {
  it('validates the email client-side', async () => {
    const fetchMock = stubFetch();
    render(<ForgotPasswordForm />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(screen.getByText('Must be a valid email address')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('always shows the same neutral confirmation (no account enumeration)', async () => {
    const fetchMock = stubFetch({ status: 202, body: { data: { message: 'ok' } } });
    const user = userEvent.setup();
    render(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText('Email'), 'Someone@Example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('status')).toHaveTextContent('If an account exists for that address');
    expect(requestUrl(fetchMock)).toBe('/api/v1/auth/password/forgot');
    expect(JSON.parse(String(requestInit(fetchMock).body))).toEqual({ email: 'someone@example.com' });
  });
});

describe('AUTH-UI-03 ResetPasswordForm', () => {
  it('reads the token from the URL fragment, removes it, and resets the password', async () => {
    window.history.replaceState(null, '', `/reset-password#token=${TOKEN}`);
    const fetchMock = stubFetch({ status: 200, body: { data: { message: 'ok' } } });
    const user = userEvent.setup();
    render(<ResetPasswordForm />);
    expect(window.location.hash).toBe('');
    await user.type(screen.getByLabelText(/^New password/), 'a brand new passphrase');
    await user.type(screen.getByLabelText('Confirm new password'), 'a brand new passphrase');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Your password has been reset');
    expect(JSON.parse(String(requestInit(fetchMock).body))).toEqual({ token: TOKEN, password: 'a brand new passphrase' });
  });

  it('rejects mismatched confirmation without calling the API', async () => {
    window.history.replaceState(null, '', `/reset-password#token=${TOKEN}`);
    const fetchMock = stubFetch();
    const user = userEvent.setup();
    render(<ResetPasswordForm />);
    await user.type(screen.getByLabelText(/^New password/), 'a brand new passphrase');
    await user.type(screen.getByLabelText('Confirm new password'), 'something different!');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('explains when the link is missing or malformed', () => {
    window.history.replaceState(null, '', '/reset-password');
    render(<ResetPasswordForm />);
    expect(screen.getByRole('alert')).toHaveTextContent('This link is invalid or has expired.');
  });
});
