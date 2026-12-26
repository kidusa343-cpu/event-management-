import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { PasswordField } from '@/components/PasswordField';

describe('AUTH-UI-01 PasswordField', () => {
  it('toggles visibility accessibly without losing the value', async () => {
    const user = userEvent.setup();
    render(<PasswordField id="pw" name="password" label="Password" autoComplete="current-password" />);
    const input = screen.getByLabelText('Password');
    await user.type(input, 'secret value');
    expect(input).toHaveAttribute('type', 'password');
    const toggle = screen.getByRole('button', { name: 'Show password' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(input).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');
    expect(input).toHaveValue('secret value');
  });

  it('links the error message to the input', () => {
    render(<PasswordField id="pw" name="password" label="Password" autoComplete="new-password" error="Too short" />);
    const input = screen.getByLabelText('Password');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Too short');
  });
});
