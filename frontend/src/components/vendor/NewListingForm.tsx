'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { LISTING_COUNTRIES, createListingSchema, type PlanCategory } from '@event-platform/shared';
import { citiesOf } from '@/lib/listing-draft';
import { vendorLinks } from '@/lib/business';
import { businessApi, issuesByPath } from '@/lib/business-api';
import { useBusiness, useSave } from './BusinessContext';
import { SelectField, TextField } from './fields';
import { useFocusFirstError } from './editor-form';

const EXAMPLES: Partial<Record<PlanCategory, string>> = { VENUES: 'The Garden Pavilion', TRANSPORTATION: 'Meskel Chauffeurs', FOOD_CATERING: 'Saba Kitchen' };

/**
 * Name and place are enough to start; the time zone and currency follow from the country. The place comes
 * from the business profile or is chosen here: nothing is assumed, because customers search by it.
 */
export function NewListingForm({ category, city, country, suggestedName }: { category: PlanCategory; city: string; country: string; suggestedName: string }) {
  const router = useRouter();
  const { orgId } = useBusiness();
  const { save, busy, errors, setErrors } = useSave();
  const form = useFocusFirstError(errors);
  const [created, setCreated] = useState(false);
  const [d, setD] = useState<{ name: string; city: string; country: string }>({ name: suggestedName, city, country: LISTING_COUNTRIES.find((c) => c.name === country)?.name ?? '' });
  const chosen = LISTING_COUNTRIES.find((c) => c.name === d.country);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || created) return;
    // Without a country only that is missing: the time zone and currency are not the vendor's to fill in here.
    const checked = createListingSchema.safeParse({ category, ...d, timezone: chosen?.timezone ?? 'UTC', currency: chosen?.currency ?? 'USD' });
    if (!checked.success) return setErrors(issuesByPath(checked.error));
    const result = await save(() => businessApi.createListing(orgId, checked.data), { refresh: false });
    if (!result) return;
    setCreated(true); // the button stays busy until the editor opens, so it cannot be created twice
    router.push(vendorLinks.listing(result.value.id));
  }

  return (
    <form ref={form} className="vd-card vd-group vd-start__form" aria-label="New listing" onSubmit={(e) => void onSubmit(e)} noValidate>
      <TextField label="Listing name" hint="What customers will see on the marketplace." placeholder={EXAMPLES[category]} maxLength={160} value={d.name} error={errors['name']} onChange={(name) => setD({ ...d, name })} />
      <SelectField label="Country" value={d.country} error={errors['country']} onChange={(v) => setD({ ...d, country: v })}
        options={[...(chosen ? [] : [{ value: '', label: 'Choose the country' }]), ...LISTING_COUNTRIES.map((c) => ({ value: c.name as string, label: c.name as string }))]}
        hint={chosen ? `Prices in ${chosen.currency}. You can change this in the details.` : 'Where you provide your services. Customers search by country and city.'} />
      <TextField label="City" placeholder={citiesOf(d.country)[0]} suggestions={citiesOf(d.country)} maxLength={100} value={d.city} error={errors['city']} onChange={(v) => setD({ ...d, city: v })} />
      <button type="submit" className="button button--primary button--large" disabled={busy || created}>{busy || created ? 'One moment…' : 'Create my draft'}</button>
    </form>
  );
}
