import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ThemeSwitcher } from '@/components/ThemeSwitcher';

describe('THEME-02 ThemeSwitcher', () => {
  it('offers Classic, Dark and Light with the current mode checked', () => {
    render(<ThemeSwitcher initial="classic" />);
    const group = screen.getByRole('radiogroup', { name: 'Appearance' });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Classic' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Dark' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Light' })).not.toBeChecked();
  });

  it('switches and persists the mode', async () => {
    render(<ThemeSwitcher initial="classic" />);
    await userEvent.setup().click(screen.getByRole('radio', { name: 'Light' }));
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(document.cookie).toContain('theme=light');
  });
});
