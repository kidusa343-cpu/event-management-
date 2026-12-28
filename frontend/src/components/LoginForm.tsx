'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { loginRequestSchema } from '@event-platform/shared';
import { api, userMessageFor } from '@/lib/api-client';
import { validateForm, type FieldErrors } from '@/lib/form';
import { safeNextPath } from '@/lib/safe-redirect';
import { PasswordField } from './PasswordField';

/** `home` is where people land when they did not come from a particular page. */
export function LoginForm({ next, home = '/venues' }: { next?: string | undefined; home?: string }) {
  const router = useRouter();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return; // duplicate-submission guard
    const form = new FormData(event.currentTarget);
    const result = validateForm(loginRequestSchema, {
      email: String(form.get('email') ?? ''),
      password: String(form.get('password') ?? ''),
    });
    setFormError(null);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      await api.login(result.data);
      router.push(safeNextPath(next, home));
      router.refresh();
    } catch (error) {
      setFormError(userMessageFor(error));
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Sign in" className="form">
      <div className="field">
        <label htmlFor="login-email">Email</label>
        <input id="login-email" name="email" type="email" autoComplete="email" aria-invalid={!!errors.email}
          aria-describedby={errors.email ? 'login-email-error' : undefined} />
        {errors.email && <p id="login-email-error" className="field-error">{errors.email}</p>}
      </div>
      <PasswordField id="login-password" name="password" label="Password" autoComplete="current-password" error={errors.password} />
      <p className="form__aside"><Link href="/forgot-password">Forgot password?</Link></p>
      {formError && <p role="alert" className="notice notice--error">{formError}</p>}
      <button type="submit" className="button button--primary button--block" disabled={submitting}>
        {submitting ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
