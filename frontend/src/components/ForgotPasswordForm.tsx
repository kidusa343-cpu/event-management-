'use client';

import { useState, type FormEvent } from 'react';
import { forgotPasswordRequestSchema } from '@event-platform/shared';
import { api, userMessageFor } from '@/lib/api-client';
import { validateForm, type FieldErrors } from '@/lib/form';

export function ForgotPasswordForm() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const result = validateForm(forgotPasswordRequestSchema, { email: String(new FormData(event.currentTarget).get('email') ?? '') });
    setFormError(null);
    if (!result.ok) return setErrors(result.errors);
    setErrors({});
    setSubmitting(true);
    try {
      await api.forgotPassword(result.data.email);
      setDone(true);
    } catch (error) {
      setFormError(userMessageFor(error));
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <p role="status" className="notice notice--success">
        If an account exists for that address, we have sent a link to reset the password. The link expires soon and can be used once.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Reset password" className="form">
      <div className="field">
        <label htmlFor="forgot-email">Email</label>
        <input id="forgot-email" name="email" type="email" autoComplete="email" aria-invalid={!!errors.email}
          aria-describedby={errors.email ? 'forgot-email-error' : undefined} />
        {errors.email && <p id="forgot-email-error" className="field-error">{errors.email}</p>}
      </div>
      {formError && <p role="alert" className="notice notice--error">{formError}</p>}
      <button type="submit" className="button button--primary" disabled={submitting}>
        {submitting ? 'Sending…' : 'Send reset link'}
      </button>
    </form>
  );
}
