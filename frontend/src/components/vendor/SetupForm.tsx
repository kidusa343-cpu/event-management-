'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { createOrganizationRequestSchema } from '@event-platform/shared';
import { rememberBusiness, vendorLinks } from '@/lib/business';
import { businessApi, businessMessageFor } from '@/lib/business-api';
import { validateForm } from '@/lib/form';

/** One question. The profile and listings are filled in afterwards, at the vendor's own pace. */
export function SetupForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const checked = validateForm(createOrganizationRequestSchema, { name: String(new FormData(event.currentTarget).get('name') ?? ''), kind: 'VENDOR' });
    if (!checked.ok) return setError(checked.errors['name'] ?? 'Enter the name of your business.');
    setError(null);
    setBusy(true);
    try {
      const business = await businessApi.createBusiness(checked.data.name);
      rememberBusiness(business.id);
      router.push(vendorLinks.dashboard);
      router.refresh();
    } catch (e) {
      setError(businessMessageFor(e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Set up your business" className="form">
      <div className="field">
        <label htmlFor="business-name">Business name</label>
        <input id="business-name" name="name" maxLength={120} autoComplete="organization" aria-invalid={!!error} aria-describedby={error ? 'business-name-error' : 'business-name-hint'} />
        <p id="business-name-hint" className="field-hint">The name customers know you by. You can change it later.</p>
        {error && <p id="business-name-error" role="alert" className="field-error">{error}</p>}
      </div>
      <button type="submit" className="button button--primary button--block" disabled={busy}>{busy ? 'One moment…' : 'Continue'}</button>
    </form>
  );
}
