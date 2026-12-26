'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { opaqueTokenSchema, PASSWORD_POLICY, passwordSchema } from '@event-platform/shared';
import { z } from 'zod';
import { api, userMessageFor } from '@/lib/api-client';
import { validateForm, type FieldErrors } from '@/lib/form';
import { PasswordField } from './PasswordField';

const schema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });

/** Reads the one-time token from the URL fragment (never sent in requests for the page) and strips it. */
function takeToken(): string | null {
  if (typeof window === 'undefined') return null;
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
  if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
  return opaqueTokenSchema.safeParse(token).success ? token : null;
}

export function ResetPasswordForm() {
  const [token] = useState(takeToken);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  if (!token) {
    return (
      <p role="alert" className="notice notice--error">
        This link is invalid or has expired. <Link href="/forgot-password">Request a new link</Link>
      </p>
    );
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !token) return;
    const form = new FormData(event.currentTarget);
    const result = validateForm(schema, { password: String(form.get('password') ?? ''), confirm: String(form.get('confirm') ?? '') });
    setFormError(null);
    if (!result.ok) return setErrors(result.errors);
    setErrors({});
    setSubmitting(true);
    try {
      await api.resetPassword(token, result.data.password);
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
        Your password has been reset and other sessions were signed out. <Link href="/login">Sign in</Link>
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Set a new password" className="form">
      <PasswordField id="reset-password" name="password" label={`New password (min. ${PASSWORD_POLICY.minLength} characters)`}
        autoComplete="new-password" error={errors.password} />
      <PasswordField id="reset-confirm" name="confirm" label="Confirm new password" autoComplete="new-password" error={errors.confirm} />
      {formError && <p role="alert" className="notice notice--error">{formError}</p>}
      <button type="submit" className="button button--primary" disabled={submitting}>
        {submitting ? 'Saving…' : 'Set new password'}
      </button>
    </form>
  );
}
