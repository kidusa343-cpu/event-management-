'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { PASSWORD_POLICY, registerRequestSchema } from '@event-platform/shared';
import { ApiError, api, userMessageFor } from '@/lib/api-client';
import { validateForm, type FieldErrors } from '@/lib/form';
import { PasswordField } from './PasswordField';

/** `signIn`: where to go next once the account exists (shown as a link when given). */
export function RegisterForm({ signIn }: { signIn?: string }) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const form = new FormData(event.currentTarget);
    const result = validateForm(registerRequestSchema, {
      displayName: String(form.get('displayName') ?? ''),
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
      await api.register(result.data);
      setDone(true);
    } catch (error) {
      if (error instanceof ApiError && error.details) {
        const fromServer: FieldErrors = {};
        for (const d of error.details) fromServer[d.path] ??= d.message;
        setErrors(fromServer);
      }
      setFormError(userMessageFor(error));
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <p role="status" className="notice notice--success">
        Thanks! If the details are valid you will receive an email with a link to verify your address.
        You can sign in now.
        {signIn && <> <Link prefetch={false} href={signIn}>Sign in</Link></>}
      </p>
    );
  }

  const field = (name: 'displayName' | 'email', label: string, type: string, autoComplete: string) => (
    <div className="field">
      <label htmlFor={`register-${name}`}>{label}</label>
      <input id={`register-${name}`} name={name} type={type} autoComplete={autoComplete}
        aria-invalid={!!errors[name]} aria-describedby={errors[name] ? `register-${name}-error` : undefined} />
      {errors[name] && <p id={`register-${name}-error`} className="field-error">{errors[name]}</p>}
    </div>
  );

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Create account" className="form">
      {field('displayName', 'Name', 'text', 'name')}
      {field('email', 'Email', 'email', 'email')}
      <PasswordField id="register-password" name="password" label={`Password (min. ${PASSWORD_POLICY.minLength} characters)`}
        autoComplete="new-password" error={errors.password} hint="Use a long passphrase. Spaces are allowed." />
      {formError && <p role="alert" className="notice notice--error">{formError}</p>}
      <button type="submit" className="button button--primary button--block" disabled={submitting}>{submitting ? 'Creating account…' : 'Create account'}</button>
    </form>
  );
}
