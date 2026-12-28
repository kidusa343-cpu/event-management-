'use client';

import { useState } from 'react';
import { MAX_LISTING_PHOTOS, type Listing } from '@event-platform/shared';
import { businessApi, type PhotoInput } from '@/lib/business-api';
import { useBusiness, useSave } from './BusinessContext';
import { PhotoManager } from './PhotoManager';
import { Panel, type EditorHandle } from './editor-form';

const photosOf = (l: Listing): PhotoInput[] => l.images.map(({ url, alt }) => ({ url, alt }));

/** Photos are saved as soon as they change; there is nothing to remember to save. */
export function PhotosSection({ listing, editor }: { listing: Listing; editor: EditorHandle }) {
  const { orgId } = useBusiness();
  const { save, busy } = useSave();
  const [pending, setPending] = useState<PhotoInput[] | null>(null);
  const photos = pending ?? photosOf(listing);

  async function change(next: PhotoInput[]) {
    setPending(next); // shown at once; if the server refuses, the saved photos come back
    const result = await save(() => businessApi.setPhotos(orgId, listing.id, next));
    if (result) editor.onSaved(result.value);
    setPending(null);
  }

  return (
    <div className="vd-form">
      <Panel title="Photos" hint="Bright, sharp and wide works best. The first photo is the cover customers see on the marketplace.">
        <PhotoManager photos={photos} max={MAX_LISTING_PHOTOS} disabled={editor.readOnly || busy} onChange={(next) => void change(next)} />
      </Panel>
      {!editor.readOnly && (
        <div className="vd-savebar">
          {editor.isDraft && <button type="button" className="button button--primary" onClick={() => editor.goOn('photos')} disabled={busy}>Continue</button>}
          <span className="vd-savebar__state" role="status">{busy ? 'Saving…' : 'Photos are saved as you add them'}</span>
        </div>
      )}
    </div>
  );
}
