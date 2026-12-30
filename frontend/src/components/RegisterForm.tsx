'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { PASSWORD_POLICY, registerRequestSchema } from '@event-platform/shared';
import { ApiError, api, userMessageFor } from '@/lib/api-client';
import { validateForm, type FieldErrors } from '@/lib/form';
import { PasswordField } from './PasswordField';

/**
 * Registering answers the same whether or not the address already had an account, so a wrong password here
 * most likely means that it did. Returns what to tell the person, or null when they are signed in.
 */
async function signInNow(signIn: string, { email, password }: { email: string; password: string }): Promise<ReactNode> {
  const link = <Link prefetch={false} href={signIn}>Sign in</Link>;
  try {
    await api.login({ email, password });
    return null;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'INVALID_CREDENTIALS') {
      return <>We could not sign you in. If this email already has an account, use the password you chose for it. {link} or <Link prefetch={false} href="/forgot-password">reset your password</Link>.</>;
    }
    return <>Your account is ready, but we could not sign you in just now. {link}</>;
  }
}

type Onward = { signIn: string; next: string };

/**
 * `business`: someone who signs up to list a business; `customer`: anybody else, while the platform sends no email.
 * They have nothing to confirm: they are signed in at once and go on to `next`; `signIn` is offered when that did
 * not work. With neither, the new customer is told to expect a mail.
 */
export function RegisterForm({ business, customer }: { business?: Onward; customer?: Onward }) {
  const onward = business ?? customer;
  const router = useRouter();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<ReactNode>(null);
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
      await api.register(business ? { ...result.data, forBusiness: true } : result.data);
      if (onward) {
        const failed = await signInNow(onward.signIn, result.data);
        if (failed) setFormError(failed);
        else {
          router.replace(onward.next);
          router.refresh();
          return; // stays busy until the next page is there
        }
      } else setDone(true);
    } catch (error) {
      if (error instanceof ApiError && error.details) {
        const fromServer: FieldErrors = {};
        for (const d of error.details) fromServer[d.path] ??= d.message;
        setErrors(fromServer);
      }
      setFormError(userMessageFor(error));
    }
    setSubmitting(false);
  }

  if (done) {
    return (
      <p role="status" className="notice notice--success">
        Thanks! If the details are valid you will receive an email with a link to verify your address.
        You can sign in now.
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
