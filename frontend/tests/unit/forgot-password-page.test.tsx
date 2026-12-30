import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ForgotPasswordPage from '@/app/forgot-password/page';

afterEach(() => vi.unstubAllEnvs());

describe('EMAIL-OFF-08 the page for a forgotten password', () => {
  it('without email it promises no mail and says whom to ask', () => {
    vi.stubEnv('SUPPORT_CONTACT', 'help@events.example');
    render(<ForgotPasswordPage />);
    expect(screen.queryByRole('form', { name: 'Reset password' })).toBeNull();
    expect(screen.queryByText(/will email you|Development note|API log/)).toBeNull();
    expect(screen.getByRole('link', { name: 'help@events.example' })).toHaveAttribute('href', 'mailto:help@events.example');
    expect(screen.getByText(/link to choose a new password/)).toBeInTheDocument();
  });

  it('a phone number or a place is shown as it is; with nothing set it still says what to do', () => {
    vi.stubEnv('SUPPORT_CONTACT', '+251 911 22 33 44 (Telegram)');
    const { unmount } = render(<ForgotPasswordPage />);
    expect(screen.getByText(/\+251 911 22 33 44 \(Telegram\)/)).toBeInTheDocument();
    unmount();
    vi.stubEnv('SUPPORT_CONTACT', '');
    render(<ForgotPasswordPage />);
    expect(screen.getByText(/the team that runs this site/)).toBeInTheDocument();
  });

  it('with email it offers the form', () => {
    vi.stubEnv('EMAIL_DELIVERY', 'log');
    render(<ForgotPasswordPage />);
    expect(screen.getByRole('form', { name: 'Reset password' })).toBeInTheDocument();
  });
});
