'use client';

import { useState } from 'react';

interface Props {
  id: string;
  name: string;
  label: string;
  autoComplete: 'current-password' | 'new-password';
  error?: string | undefined;
  hint?: string;
}

/** Password input with an accessible show/hide toggle. */
export function PasswordField({ id, name, label, autoComplete, error, hint }: Props) {
  const [visible, setVisible] = useState(false);
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password-input">
        <input id={id} name={name} type={visible ? 'text' : 'password'} autoComplete={autoComplete}
          aria-invalid={!!error} aria-describedby={describedBy} spellCheck={false} autoCapitalize="none" />
        <button type="button" className="password-input__toggle" aria-controls={id} aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}>
          {visible ? 'Hide password' : 'Show password'}
        </button>
      </div>
      {hint && <p id={`${id}-hint`} className="field-hint">{hint}</p>}
      {error && <p id={`${id}-error`} className="field-error">{error}</p>}
    </div>
  );
}
