'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type FormEvent } from 'react';
import { LISTING_FORMS, MAX_OPTION_PHOTOS, PRICE_UNIT_DIMENSIONS, listingOptionInputSchema, parseAmount, type ExtraUnit, type ListingOption, type PriceUnit, type VendorCategory, type VendorListing } from '@event-platform/shared';
import { capitalize, optionNoun, plural, vendorLinks } from '@/lib/business';
import { businessApi, issuesByPath } from '@/lib/business-api';
import type { FieldErrors } from '@/lib/form';
import { draftToOption, filledSpecs, newExtra, newPackage, newSpec, optionToDraft, rowKey, type ExtraDraft, type OptionDraft, type PackageDraft } from '@/lib/listing-draft';
import { DIMENSION_LABELS, UNIT_SUFFIX, formatPrice } from '@/lib/vendor-format';
import { PageHead, StatusPill } from './Bits';
import { useBusiness, useSave } from './BusinessContext';
import { Icon } from './Icon';
import { PhotoManager } from './PhotoManager';
import { UnsavedGuard } from './UnsavedGuard';
import { Panel, useFocusFirstError } from './editor-form';
import { ChipsField, SelectField, Switch, TextArea, TextField } from './fields';

const unitOptions = <U extends PriceUnit | ExtraUnit>(units: readonly U[], current: U) => [...new Set([...units, current])].map((u) => ({ value: u, label: capitalize(UNIT_SUFFIX[u]) }));

/** One package as a card customers will compare: the price large, then exactly what it includes. */
function PackageCard({ p, index, category, currency, errors, change, copy, remove }: { p: PackageDraft; index: number; category: VendorCategory; currency: string; errors: FieldErrors; change: (next: PackageDraft) => void; copy: (() => void) | null; remove: (() => void) | null }) {
  const form = LISTING_FORMS[category];
  const at = (field: string) => errors[`packages.${index}.${field}`];
  const [counted] = PRICE_UNIT_DIMENSIONS[p.unit];
  const minor = parseAmount(p.price);
  const name = p.name.trim() || `Package ${index + 1}`;
  const each = counted ? DIMENSION_LABELS[counted].toLowerCase() : null;
  return (
    <li className="vd-card vd-package" aria-label={name}>
      <header className="vd-package__head">
        <span className="vd-package__name">{name}</span>
        <span className="vd-package__price">{minor ? formatPrice(minor, currency) : 'Your price'}</span>
        <span className="field-hint">{UNIT_SUFFIX[p.unit]}</span>
      </header>
      {errors[`packages.${index}`] && <p className="field-error">{errors[`packages.${index}`]}</p>}
      <TextField label="Package name" placeholder={form.pricingModel === 'PACKAGE_TIERS' ? 'Classic' : 'Standard'} value={p.name} maxLength={160} error={at('name')} onChange={(v) => change({ ...p, name: v })} />
      <div className="vd-fields vd-fields--2 vd-fields--pair">
        <TextField label="Price" prefix={currency} inputMode="decimal" value={p.price} error={at('priceMinor')} onChange={(price) => change({ ...p, price })} />
        <SelectField label="Charged" value={p.unit} options={unitOptions(form.units, p.unit)} error={at('unit')} onChange={(unit) => change({ ...p, unit })} />
      </div>
      <ChipsField label="What the price includes" placeholder="Add your own" value={p.includes} max={20} suggestions={form.includes} error={at('includes')} onChange={(includes) => change({ ...p, includes })} />
      <TextArea label="A few words about it" placeholder="Optional" rows={2} value={p.description} maxLength={1000} error={at('description')} onChange={(description) => change({ ...p, description })} />
      {(each || p.capacity || form.pricingModel === 'GUEST_TIERS') && (
        <div className="vd-fields vd-fields--2 vd-fields--pair">
          {each && <TextField label={`Fewest ${each}`} inputMode="numeric" value={p.min} error={at('minQuantity')} onChange={(min) => change({ ...p, min })} />}
          {each && <TextField label={`Most ${each}`} inputMode="numeric" placeholder="No limit" value={p.max} error={at('maxQuantity')} onChange={(max) => change({ ...p, max })} />}
          {!each && <TextField label="Serves up to" suffix="guests" inputMode="numeric" value={p.capacity} error={at('capacity')} onChange={(capacity) => change({ ...p, capacity })} />}
        </div>
      )}
      <div className="vd-package__tools">
        {copy && <button type="button" className="vd-remove" aria-label={`Copy ${name}`} onClick={copy}><Icon name="plus" />Copy</button>}
        {remove && <button type="button" className="vd-remove" aria-label={`Remove ${name}`} onClick={remove}><Icon name="trash" />Remove</button>}
      </div>
    </li>
  );
}

function ExtraRow({ e, index, category, currency, errors, change, remove }: { e: ExtraDraft; index: number; category: VendorCategory; currency: string; errors: FieldErrors; change: (next: ExtraDraft) => void; remove: () => void }) {
  const at = (field: string) => errors[`extras.${index}.${field}`];
  const name = e.name.trim() || `Service ${index + 1}`;
  return (
    <li className="vd-row" aria-label={name}>
      {errors[`extras.${index}`] && <p className="field-error">{errors[`extras.${index}`]}</p>}
      <div className="vd-fields vd-fields--extra">
        <TextField label="Service" value={e.name} maxLength={160} error={at('name')} onChange={(v) => change({ ...e, name: v })} />
        <TextField label="Price" prefix={currency} inputMode="decimal" value={e.price} error={at('priceMinor')} onChange={(price) => change({ ...e, price })} />
        <SelectField label="Charged" value={e.unit} options={unitOptions(LISTING_FORMS[category].extraUnits, e.unit)} error={at('unit')} onChange={(unit) => change({ ...e, unit })} />
        {e.unit !== 'PER_EVENT' && <TextField label="Most per booking" inputMode="numeric" placeholder="No limit" value={e.max} error={at('maxQuantity')} onChange={(max) => change({ ...e, max })} />}
      </div>
      <button type="button" className="vd-remove" aria-label={`Remove ${name}`} onClick={remove}><Icon name="trash" />Remove</button>
    </li>
  );
}

/** One vehicle, menu, room…: its words, photos, prices and additional services, saved together. */
export function OptionEditor({ listing, option }: { listing: VendorListing; option: ListingOption | null }) {
  const router = useRouter();
  const { orgId, can, notify } = useBusiness();
  const { save, busy, errors, setErrors } = useSave();
  const formRef = useFocusFirstError(errors);
  const { category, currency } = listing;
  const form = LISTING_FORMS[category];
  const [one] = optionNoun(category);
  const [saved, setSaved] = useState(() => optionToDraft(category, option));
  const [d, setD] = useState(saved);
  const [done, setDone] = useState(false);
  const dirty = useMemo(() => JSON.stringify(d) !== JSON.stringify(saved), [d, saved]);
  const set = <K extends keyof OptionDraft>(key: K, value: OptionDraft[K]) => setD((x) => ({ ...x, [key]: value }));
  const back = vendorLinks.listing(listing.id, 'pricing');
  const extrasLeft = form.extras.filter((name) => !d.extras.some((e) => e.name.toLowerCase() === name.toLowerCase()));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || done) return;
    const checked = listingOptionInputSchema.safeParse(draftToOption(category, d));
    if (!checked.success) {
      setErrors(specPaths(issuesByPath(checked.error), d));
      return notify('Please check the highlighted fields.', 'problem');
    }
    const what = checked.data.name;
    if (!option) {
      const result = await save(() => businessApi.addOption(orgId, listing.id, checked.data), { ok: `${what} was added.`, refresh: false });
      if (!result) return;
      setDone(true);
      setSaved(d);
      return router.push(back);
    }
    const result = await save(() => businessApi.updateOption(orgId, listing.id, option.id, checked.data), { ok: listing.status === 'PUBLISHED' ? 'Saved. Customers see it now.' : 'Saved' });
    const fresh = result?.value.kind === 'VENDOR' ? result.value.options.find((o) => o.id === option.id) : undefined;
    if (!fresh) return;
    const next = optionToDraft(category, fresh);
    setSaved(next);
    setD(next);
  }

  return (
    <>
      <PageHead eyebrow={listing.name} title={option ? option.name : `Add ${/^[aeiou]/.test(one) ? 'an' : 'a'} ${one}`} back={{ href: back, label: listing.name }}>
        {option && !option.active && <StatusPill tone="neutral">Paused</StatusPill>}
        {option && <Link prefetch={false} href={vendorLinks.calendar(listing.id, option.id)} className="button button--ghost button--small"><Icon name="calendar" />Its calendar</Link>}
      </PageHead>
      <form ref={formRef} className="vd-form" aria-label={option ? `Edit ${option.name}` : `New ${one}`} onSubmit={(e) => void onSubmit(e)} noValidate>
        <fieldset className="vd-form__fields" disabled={!can.edit}>
          <div className="vd-duo">
            <Panel title="The essentials">
              <TextField label={form.option.name} placeholder={form.option.namePlaceholder} value={d.name} maxLength={160} error={errors['name']} onChange={(v) => set('name', v)} />
              <TextField label={form.option.subtitle} placeholder={form.option.subtitlePlaceholder} value={d.subtitle} maxLength={160} error={errors['subtitle']} onChange={(v) => set('subtitle', v)} />
              {form.option.capacity && <TextField label={form.option.capacity} inputMode="numeric" value={d.capacity} error={errors['capacity']} onChange={(v) => set('capacity', v)} />}
              <TextArea label="Description" placeholder={form.option.descriptionPlaceholder} rows={5} value={d.description} maxLength={3000} error={errors['description']} onChange={(v) => set('description', v)} />
            </Panel>
            <Panel title="At a glance" hint="Short facts customers compare. Leave out what does not apply."
              action={d.specs.length < 12 && <button type="button" className="button button--ghost button--small" onClick={() => set('specs', [...d.specs, newSpec()])}><Icon name="plus" />Add your own</button>}>
              {errors['specs'] && <p className="field-error">{errors['specs']}</p>}
              <ul className="vd-specs">
                {d.specs.map((s) => {
                  const edit = (next: Partial<typeof s>) => set('specs', d.specs.map((x) => (x.key === s.key ? { ...x, ...next } : x)));
                  return s.own ? (
                    <li key={s.key} className="vd-specs__own">
                      <TextField label="What" placeholder="Colour" value={s.label} maxLength={40} error={errors[`specs.${s.key}.label`]} onChange={(label) => edit({ label })} />
                      <TextField label="Answer" placeholder="Midnight blue" value={s.value} maxLength={120} error={errors[`specs.${s.key}.value`]} onChange={(value) => edit({ value })} />
                      <button type="button" className="vd-specs__remove" aria-label={`Remove ${s.label || 'this detail'}`} onClick={() => set('specs', d.specs.filter((x) => x.key !== s.key))}><Icon name="close" /></button>
                    </li>
                  ) : (
                    <li key={s.key}><TextField label={s.label} placeholder={s.placeholder} value={s.value} maxLength={120} error={errors[`specs.${s.key}.value`]} onChange={(value) => edit({ value })} /></li>
                  );
                })}
              </ul>
            </Panel>
          </div>

          <Panel title="Photos" hint={`Of this ${one} itself. The first is its cover.`}>
            {errors['photos'] && <p className="field-error">{errors['photos']}</p>}
            <PhotoManager photos={d.photos} max={MAX_OPTION_PHOTOS} disabled={!can.edit} onChange={(photos) => set('photos', photos)} />
          </Panel>

          <section aria-labelledby="packages-h">
            <header className="vd-section-head">
              <div>
                <h2 id="packages-h" className="vd-group__title">Prices</h2>
                <p className="field-hint">One price is enough. Add packages when customers can choose between them.{option && option.bookingCount > 0 ? ` ${plural(option.bookingCount, 'booking')} already made ${option.bookingCount === 1 ? 'keeps its' : 'keep their'} price.` : ' Bookings keep the price the customer agreed to, even if you change it later.'}</p>
              </div>
            </header>
            {errors['packages'] && <p className="field-error">{errors['packages']}</p>}
            <ul className="vd-grid vd-grid--packages">
              {d.packages.map((p, i) => (
                <PackageCard key={p.key} p={p} index={i} category={category} currency={currency} errors={errors}
                  change={(next) => set('packages', d.packages.map((x) => (x.key === p.key ? next : x)))}
                  copy={can.edit && d.packages.length < 12 ? () => { const { id: _id, ...rest } = p; set('packages', [...d.packages, { ...rest, key: rowKey(), name: p.name ? `${p.name} (copy)` : '' }]); } : null}
                  remove={can.edit && d.packages.length > 1 ? () => set('packages', d.packages.filter((x) => x.key !== p.key)) : null} />
              ))}
              {can.edit && d.packages.length < 12 && (
                <li><button type="button" className="vd-add" onClick={() => set('packages', [...d.packages, newPackage(category)])}><span className="vd-seal"><Icon name="plus" /></span><strong>Add a package</strong><span className="field-hint">Another way to buy this {one}</span></button></li>
              )}
            </ul>
          </section>

          <Panel title="Additional services" hint="Extras customers can add to any package, each with its own price."
            action={d.extras.length < 20 && <button type="button" className="button button--ghost button--small" onClick={() => set('extras', [...d.extras, newExtra(category)])}><Icon name="plus" />Add a service</button>}>
            {errors['extras'] && <p className="field-error">{errors['extras']}</p>}
            {d.extras.length > 0 && (
              <ul className="vd-rows">
                {d.extras.map((e, i) => (
                  <ExtraRow key={e.key} e={e} index={i} category={category} currency={currency} errors={errors} change={(next) => set('extras', d.extras.map((x) => (x.key === e.key ? next : x)))} remove={() => set('extras', d.extras.filter((x) => x.key !== e.key))} />
                ))}
              </ul>
            )}
            {can.edit && extrasLeft.length > 0 && d.extras.length < 20 && (
              <ul className="vd-chips__ideas" aria-label="Usual additional services">
                {extrasLeft.map((name) => <li key={name}><button type="button" className="vd-idea" onClick={() => set('extras', [...d.extras, newExtra(category, name)])}><Icon name="plus" />{name}</button></li>)}
              </ul>
            )}
          </Panel>

          <Panel title="Good to know">
            <ChipsField label="Highlights" hint="Short points shown with this offer." placeholder="Add your own" value={d.features} max={20} error={errors['features']} onChange={(v) => set('features', v)} />
            <Switch label="Show to customers" hint={`Switch it off to pause this ${one}. Bookings already made stay as they are.`} checked={d.active} onChange={(v) => set('active', v)} />
          </Panel>
        </fieldset>
        {can.edit && (
          <div className="vd-savebar" data-dirty={dirty || undefined}>
            <button type="submit" className="button button--primary" disabled={busy || done || (option !== null && !dirty)}>{busy || done ? 'Saving…' : option ? 'Save changes' : `Add this ${one}`}</button>
            {option && dirty && !busy ? <button type="button" className="button button--ghost" onClick={() => { setD(saved); setErrors({}); }}>Undo</button> : <Link prefetch={false} href={back} className="button button--ghost">{option ? 'Back' : 'Cancel'}</Link>}
            <span className="vd-savebar__state">{dirty ? 'Not saved yet' : option ? 'Everything here is saved' : ''}</span>
          </div>
        )}
      </form>
      <UnsavedGuard dirty={dirty && !done} />
    </>
  );
}

/** Empty details are left out when saving, so a message's position is turned back into the row it belongs to. */
function specPaths(errors: FieldErrors, d: OptionDraft): FieldErrors {
  const sent = filledSpecs(d);
  return Object.fromEntries(Object.entries(errors).map(([path, message]) => [path.replace(/^specs\.(\d+)/, (_, i: string) => `specs.${sent[Number(i)]?.key ?? i}`), message]));
}
