'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Listing, ListingCard } from '@event-platform/shared';
import { publicHref, vendorLinks } from '@/lib/business';
import { businessApi } from '@/lib/business-api';
import { useBusiness, useSave } from './BusinessContext';
import { ConfirmDialog } from './ConfirmDialog';
import { Icon } from './Icon';
import { Menu } from './Menu';

/** Publishing, unpublishing and deleting, with the questions asked first. Shared by the cards and the editor. */
export function useListingActions(listing: Pick<ListingCard, 'id' | 'name'>, onSaved?: (listing: Listing) => void) {
  const router = useRouter();
  const { orgId } = useBusiness();
  const { save, busy } = useSave();
  const [ask, setAsk] = useState<'unpublish' | 'delete' | null>(null);
  const { id, name } = listing;

  async function publish() {
    const result = await save(() => businessApi.publish(orgId, id), { ok: `${name} is live on the marketplace.` });
    if (result) onSaved?.(result.value);
  }
  async function unpublish() {
    const result = await save(() => businessApi.unpublish(orgId, id), { ok: `${name} is no longer shown to customers.` });
    setAsk(null);
    if (result) onSaved?.(result.value);
  }
  async function remove() {
    // In the editor there is nothing left to refresh: its own page went with the listing.
    const inEditor = onSaved !== undefined;
    const result = await save(() => businessApi.removeListing(orgId, id), { ok: `${name} was deleted.`, refresh: !inEditor });
    setAsk(null);
    if (result && inEditor) router.push(vendorLinks.listings);
  }

  const dialogs = (
    <>
      <ConfirmDialog open={ask === 'unpublish'} title={`Take ${name} off the marketplace?`} confirm="Unpublish" cancel="Keep it live" danger={false} busy={busy} onConfirm={() => void unpublish()} onClose={() => setAsk(null)}>
        <p>Customers will no longer find or book it. Confirmed bookings stay as they are, and you can publish it again at any time.</p>
      </ConfirmDialog>
      <ConfirmDialog open={ask === 'delete'} title={`Delete ${name}?`} confirm="Delete listing" busy={busy} onConfirm={() => void remove()} onClose={() => setAsk(null)}>
        <p>Its photos, prices and dates are removed for good. A listing with bookings on record cannot be deleted; unpublish it instead.</p>
      </ConfirmDialog>
    </>
  );
  return { publish, askUnpublish: () => setAsk('unpublish'), askDelete: () => setAsk('delete'), busy, dialogs };
}

/** The "More" menu on a listing's card. */
export function ListingMenu({ listing }: { listing: Pick<ListingCard, 'id' | 'name' | 'kind' | 'slug' | 'status' | 'missing'> }) {
  const { can } = useBusiness();
  const actions = useListingActions(listing);
  const live = listing.status === 'PUBLISHED';
  if (!live && !can.edit) return null;
  return (
    <>
      <Menu label={`More for ${listing.name}`}>
        {live && <a href={publicHref(listing)} target="_blank" rel="noopener"><Icon name="eye" />View as a customer</a>}
        {can.edit && live && <button type="button" onClick={actions.askUnpublish}><Icon name="pause" />Unpublish</button>}
        {can.edit && listing.status === 'DRAFT' && listing.missing === 0 && <button type="button" onClick={() => void actions.publish()} disabled={actions.busy}><Icon name="play" />Publish</button>}
        {can.edit && <button type="button" data-danger="" onClick={actions.askDelete}><Icon name="trash" />Delete</button>}
      </Menu>
      {actions.dialogs}
    </>
  );
}
