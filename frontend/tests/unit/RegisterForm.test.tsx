import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { RegisterForm } from '@/components/RegisterForm';
import { requestInit, stubFetch } from '../helpers';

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

  it('leads new vendors to their own sign-in page', async () => {
    stubFetch({ status: 202, body: { data: { message: 'ok' } } });
    render(<RegisterForm signIn="/vendor/login?next=%2Fvendor%2Fsetup" />);
    await submit({ name: 'Alice', email: 'alice@example.com', password: 'x'.repeat(12) });
    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/vendor/login?next=%2Fvendor%2Fsetup');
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
