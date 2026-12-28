'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { LISTING_COUNTRIES, createListingSchema, type PlanCategory } from '@event-platform/shared';
import { vendorLinks } from '@/lib/business';
import { businessApi, issuesByPath } from '@/lib/business-api';
import { useBusiness, useSave } from './BusinessContext';
import { SelectField, TextField } from './fields';
import { useFocusFirstError } from './editor-form';

const EXAMPLES: Partial<Record<PlanCategory, string>> = { VENUES: 'The Garden Pavilion', TRANSPORTATION: 'Meskel Chauffeurs', FOOD_CATERING: 'Saba Kitchen' };

/** Name and place are enough to start; the time zone and currency follow from the country. */
export function NewListingForm({ category, city, country, suggestedName }: { category: PlanCategory; city: string; country: string; suggestedName: string }) {
  const router = useRouter();
  const { orgId } = useBusiness();
  const { save, busy, errors, setErrors } = useSave();
  const form = useFocusFirstError(errors);
  const [created, setCreated] = useState(false);
  const [d, setD] = useState({ name: suggestedName, city, country: LISTING_COUNTRIES.find((c) => c.name === country)?.name ?? LISTING_COUNTRIES[0].name });

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || created) return;
    const { timezone, currency } = LISTING_COUNTRIES.find((c) => c.name === d.country)!;
    const checked = createListingSchema.safeParse({ category, ...d, timezone, currency });
    if (!checked.success) return setErrors(issuesByPath(checked.error));
    const result = await save(() => businessApi.createListing(orgId, checked.data), { refresh: false });
    if (!result) return;
    setCreated(true); // the button stays busy until the editor opens, so it cannot be created twice
    router.push(vendorLinks.listing(result.value.id));
  }

  return (
    <form ref={form} className="vd-card vd-group vd-start__form" aria-label="New listing" onSubmit={(e) => void onSubmit(e)} noValidate>
      <TextField label="Listing name" hint="What customers will see on the marketplace." placeholder={EXAMPLES[category]} maxLength={160} value={d.name} error={errors['name']} onChange={(name) => setD({ ...d, name })} />
      <TextField label="City" placeholder="Addis Ababa" maxLength={100} value={d.city} error={errors['city']} onChange={(v) => setD({ ...d, city: v })} />
      <SelectField label="Country" value={d.country} options={LISTING_COUNTRIES.map((c) => ({ value: c.name, label: c.name }))} error={errors['country']} onChange={(v) => setD({ ...d, country: v })}
        hint={`Prices in ${LISTING_COUNTRIES.find((c) => c.name === d.country)!.currency}. You can change this in the details.`} />
      <button type="submit" className="button button--primary button--large" disabled={busy || created}>{busy || created ? 'One moment…' : 'Create my draft'}</button>
    </form>
  );
}
