'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { updateVendorListingSchema, updateVenueListingSchema, type Listing, type ListingSection, type UpdateVendorListing, type UpdateVenueListing } from '@event-platform/shared';
import { businessApi, issuesByPath } from '@/lib/business-api';
import type { FieldErrors } from '@/lib/form';
import { useBusiness, useSave } from './BusinessContext';

/** What every part of the listing editor shares with the page around it. */
export interface EditorHandle {
  readOnly: boolean;
  /** Not on the marketplace yet: saving leads on to the next part. */
  isDraft: boolean;
  onSaved: (listing: Listing) => void;
  onDirty: (section: ListingSection, dirty: boolean) => void;
  /** What is being typed, so the preview card can follow along. */
  onTyping: (section: ListingSection, change: Partial<Listing>) => void;
  goOn: (section: ListingSection) => void;
}

/** Moves to the first field that needs attention, once its message is on the page. */
export function useFocusFirstError(errors: FieldErrors) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (Object.keys(errors).length > 0) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);
  return form;
}

/**
 * One part of the listing editor: what is typed, whether it differs from what is saved, and saving only
 * this part's own fields. The shared rules check it in the browser first; the API checks it again.
 */
export function useSectionForm<L extends Listing, D extends object>({ listing, section, editor, toDraft, toBody, toPreview }: {
  listing: L;
  section: ListingSection;
  editor: EditorHandle;
  toDraft: (listing: L) => D;
  toBody: (draft: D) => UpdateVendorListing | UpdateVenueListing;
  toPreview?: (draft: D) => Partial<Listing>;
}) {
  const { orgId, notify } = useBusiness();
  const { save, busy, errors, setErrors } = useSave();
  const form = useFocusFirstError(errors);
  const [saved, setSaved] = useState(() => toDraft(listing));
  const [draft, setDraft] = useState(saved);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);

  const { onDirty, onTyping } = editor;
  useEffect(() => onDirty(section, dirty), [onDirty, section, dirty]);
  useEffect(() => {
    if (toPreview) onTyping(section, toPreview(draft));
  }, [onTyping, section, toPreview, draft]);

  const set = <K extends keyof D>(key: K, value: D[K]) => setDraft((d) => ({ ...d, [key]: value }));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!dirty) return editor.goOn(section);
    const checked = (listing.kind === 'VENUE' ? updateVenueListingSchema : updateVendorListingSchema).safeParse(toBody(draft));
    if (!checked.success) {
      setErrors(issuesByPath(checked.error));
      notify('Please check the highlighted fields.', 'problem');
      return;
    }
    const result = await save(() => businessApi.updateListing(orgId, listing.id, checked.data), { ok: editor.isDraft ? 'Saved' : 'Saved. Customers see it now.' });
    if (!result) return;
    const next = toDraft(result.value as L);
    setSaved(next);
    setDraft(next);
    editor.onSaved(result.value);
    if (editor.isDraft) editor.goOn(section);
  }

  return { form, draft, set, setDraft, dirty, busy, errors, onSubmit, undo: () => { setDraft(saved); setErrors({}); } };
}

/** The frame of one part: its fields, then saving. Read-only for members who may only look. */
export function SectionForm({ label, editor, last = false, state, children }: {
  label: string;
  editor: EditorHandle;
  last?: boolean;
  state: Pick<ReturnType<typeof useSectionForm>, 'form' | 'dirty' | 'busy' | 'onSubmit' | 'undo'>;
  children: ReactNode;
}) {
  const { form, dirty, busy, onSubmit, undo } = state;
  return (
    <form ref={form} className="vd-form" aria-label={label} onSubmit={(e) => void onSubmit(e)} noValidate>
      <fieldset className="vd-form__fields" disabled={editor.readOnly}>{children}</fieldset>
      {!editor.readOnly && (
        <div className="vd-savebar" data-dirty={dirty || undefined}>
          <button type="submit" className="button button--primary" disabled={busy || (!dirty && !editor.isDraft)}>
            {busy ? 'Saving…' : !editor.isDraft ? 'Save changes' : `${dirty ? 'Save and ' : ''}${last ? 'finish' : 'continue'}`.replace(/^./, (c) => c.toUpperCase())}
          </button>
          {dirty && !busy && <button type="button" className="button button--ghost" onClick={undo}>Undo</button>}
          <span className="vd-savebar__state">{dirty ? 'Not saved yet' : 'Everything here is saved'}</span>
        </div>
      )}
    </form>
  );
}

/** A titled group of fields on its own card. */
export function Panel({ title, hint, children, action }: { title: string; hint?: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="vd-card vd-group" aria-label={title}>
      <header className="vd-group__head">
        <div>
          <h3 className="vd-group__title">{title}</h3>
          {hint && <p className="field-hint">{hint}</p>}
        </div>
        {action}
      </header>
      <div className="vd-group__body">{children}</div>
    </section>
  );
}
