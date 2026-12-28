'use client';

import Link from 'next/link';
import { useState } from 'react';
import { LISTING_FORMS, type ListingOption, type VendorListing } from '@event-platform/shared';
import { capitalize, optionNoun, plural, vendorLinks } from '@/lib/business';
import { businessApi } from '@/lib/business-api';
import { optionCopy, optionInput } from '@/lib/listing-draft';
import { formatPrice, UNIT_SUFFIX } from '@/lib/vendor-format';
import { CardPhoto, StatusPill } from './Bits';
import { useBusiness, useSave } from './BusinessContext';
import { ConfirmDialog } from './ConfirmDialog';
import { Icon } from './Icon';
import { Menu } from './Menu';
import type { EditorHandle } from './editor-form';

function OptionCard({ listing, option, editor }: { listing: VendorListing; option: ListingOption; editor: EditorHandle }) {
  const { orgId } = useBusiness();
  const { save, busy } = useSave();
  const [asking, setAsking] = useState(false);
  const [noun] = optionNoun(listing.category);
  const edit = vendorLinks.option(listing.id, option.id);

  async function run(action: () => ReturnType<typeof businessApi.addOption>, ok: string) {
    const result = await save(action, { ok });
    setAsking(false);
    if (result) editor.onSaved(result.value);
  }

  return (
    <li className="vd-tilt" data-tilt="" data-testid={`option-${option.id}`}>
      <article className="vd-card vd-option" data-paused={!option.active || undefined}>
        <Link prefetch={false} href={edit} className="vd-option__link">
          <span className="vd-card__media"><CardPhoto image={option.images[0] ?? null} name={option.name} sizes="(max-width: 700px) 100vw, 33vw" /></span>
          {!option.active && <span className="vd-card__badge"><StatusPill tone="neutral">Paused</StatusPill></span>}
          <span className="vd-option__text">
            <span className="vd-card__title">{option.name}</span>
            {option.subtitle && <span className="field-hint">{option.subtitle}</span>}
          </span>
        </Link>
        <ul className="vd-pricelist" aria-label={`Prices of ${option.name}`}>
          {option.packages.slice(0, 4).map((p) => (
            <li key={p.id}>
              <span>{p.name}</span>
              <span><strong>{formatPrice(p.priceMinor, listing.currency)}</strong> {UNIT_SUFFIX[p.unit]}</span>
            </li>
          ))}
          {option.packages.length > 4 && <li className="field-hint">and {plural(option.packages.length - 4, 'more package')}</li>}
          {option.extras.length > 0 && <li className="field-hint">{plural(option.extras.length, 'additional service')}</li>}
        </ul>
        <div className="vd-card__actions">
          <Link prefetch={false} href={edit} className="button button--ghost button--small"><Icon name={editor.readOnly ? 'eye' : 'edit'} />{editor.readOnly ? 'Open' : 'Edit'}</Link>
          <Link prefetch={false} href={vendorLinks.calendar(listing.id, option.id)} className="button button--ghost button--small"><Icon name="calendar" />Dates</Link>
          {!editor.readOnly && (
            <Menu label={`More for ${option.name}`}>
              <button type="button" disabled={busy} onClick={() => void run(() => businessApi.updateOption(orgId, listing.id, option.id, optionInput(option, { active: !option.active })), option.active ? `${option.name} is paused. Customers no longer see it.` : `${option.name} is shown to customers again.`)}>
                <Icon name={option.active ? 'pause' : 'play'} />{option.active ? 'Pause' : 'Show again'}
              </button>
              <button type="button" disabled={busy} onClick={() => void run(() => businessApi.addOption(orgId, listing.id, optionCopy(option, listing.options.map((o) => o.name))), `${option.name} was copied.`)}>
                <Icon name="plus" />Make a copy
              </button>
              <button type="button" data-danger="" onClick={() => setAsking(true)}><Icon name="trash" />Delete</button>
            </Menu>
          )}
        </div>
      </article>
      <ConfirmDialog open={asking} title={`Delete ${option.name}?`} confirm={`Delete ${noun}`} busy={busy} onClose={() => setAsking(false)}
        onConfirm={() => void run(() => businessApi.removeOption(orgId, listing.id, option.id), `${option.name} was deleted.`)}>
        <p>Its photos, prices and dates are removed for good. If it already has bookings it cannot be deleted; pause it instead.</p>
      </ConfirmDialog>
    </li>
  );
}

/** Everything this listing sells: one card for each vehicle, menu, room… with its prices side by side. */
export function OptionsSection({ listing, editor }: { listing: VendorListing; editor: EditorHandle }) {
  const [one, many] = optionNoun(listing.category);
  return (
    <div className="vd-form">
      <header className="vd-section-head">
        <div>
          <h3 className="vd-group__title">{listing.options.length ? `Your ${many}` : `Add your first ${one}`}</h3>
          <p className="field-hint">{listing.options.length ? `Each ${one} has its own photos, prices and calendar. A booking keeps the price the customer agreed to, so new prices only affect new bookings.` : LISTING_FORMS[listing.category].intro}</p>
        </div>
      </header>
      <ul className="vd-grid vd-grid--options">
        {listing.options.map((o) => <OptionCard key={o.id} listing={listing} option={o} editor={editor} />)}
        {!editor.readOnly && (
          <li>
            <Link prefetch={false} href={vendorLinks.newOption(listing.id)} className="vd-add">
              <span className="vd-seal"><Icon name="plus" /></span>
              <strong>{capitalize(`add ${/^[aeiou]/.test(one) ? 'an' : 'a'} ${one}`)}</strong>
              <span className="field-hint">With your own price</span>
            </Link>
          </li>
        )}
      </ul>
      {!editor.readOnly && editor.isDraft && listing.options.length > 0 && (
        <div className="vd-savebar">
          <button type="button" className="button button--primary" onClick={() => editor.goOn('pricing')}>Continue</button>
          <span className="vd-savebar__state">{capitalize(many)} are saved one by one</span>
        </div>
      )}
    </div>
  );
}
