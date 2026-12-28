'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { LISTING_SECTIONS, type Listing, type ListingSection } from '@event-platform/shared';
import { LISTING_STATUS, categoryName, plural, publicHref, sectionLabel, vendorLinks } from '@/lib/business';
import { PageHead, StatusPill } from './Bits';
import { useBusiness } from './BusinessContext';
import { Icon } from './Icon';
import { useListingActions } from './ListingActions';
import { ListingPreview } from './ListingPreview';
import { followStrip } from './Strip';
import { UnsavedGuard } from './UnsavedGuard';
import { VendorDays, VenueHours } from './AvailabilitySection';
import { VendorDetails, VenueDetails } from './DetailsSection';
import { OptionsSection } from './OptionsSection';
import { PhotosSection } from './PhotosSection';
import { VendorTerms, VenueTerms } from './TermsSection';
import { VenuePrices } from './VenuePrices';
import type { EditorHandle } from './editor-form';

function Section({ section, listing, editor }: { section: ListingSection; listing: Listing; editor: EditorHandle }) {
  if (section === 'photos') return <PhotosSection listing={listing} editor={editor} />;
  if (listing.kind === 'VENUE') {
    if (section === 'details') return <VenueDetails listing={listing} editor={editor} />;
    if (section === 'pricing') return <VenuePrices listing={listing} editor={editor} />;
    if (section === 'availability') return <VenueHours listing={listing} editor={editor} />;
    return <VenueTerms listing={listing} editor={editor} />;
  }
  if (section === 'details') return <VendorDetails listing={listing} editor={editor} />;
  if (section === 'pricing') return <OptionsSection listing={listing} editor={editor} />;
  if (section === 'availability') return <VendorDays listing={listing} editor={editor} />;
  return <VendorTerms listing={listing} editor={editor} />;
}

/**
 * One listing: five short parts, a checklist that says what customers still need to see, and the
 * marketplace card as it will look. Every part keeps what was typed while the vendor looks at another.
 */
export function ListingEditor({ listing: loaded, section: opened }: { listing: Listing; section: ListingSection }) {
  const { can, notify } = useBusiness();
  const [listing, setListing] = useState(loaded);
  const [seen, setSeen] = useState(loaded);
  if (loaded !== seen) {
    // The page's own data was refreshed: it is at least as new as what was kept here.
    setSeen(loaded);
    setListing(loaded);
  }
  const [section, setSection] = useState(opened);
  const [dirty, setDirty] = useState<Partial<Record<ListingSection, boolean>>>({});
  const [typing, setTyping] = useState<Partial<Record<ListingSection, Partial<Listing>>>>({});
  const tabs = useRef<HTMLDivElement>(null);
  const ready = useRef<HTMLElement>(null);
  const actions = useListingActions(listing, setListing);

  const open = useCallback((next: ListingSection, focus: 'tab' | 'panel' = 'panel') => {
    setSection(next);
    window.history.replaceState(window.history.state, '', `?section=${next}`);
    requestAnimationFrame(() => {
      const el = document.getElementById(`${focus}-${next}`);
      el?.focus({ preventScroll: true });
      if (focus === 'panel') tabs.current?.scrollIntoView({ block: 'start', behavior: 'auto' });
    });
  }, []);

  // On a phone the parts scroll sideways: keep the open one in view.
  useEffect(() => followStrip(tabs.current, document.getElementById(`tab-${section}`)), [section]);

  const isDraft = listing.status !== 'PUBLISHED';
  const editor = useMemo<EditorHandle>(() => ({
    readOnly: !can.edit,
    isDraft,
    onSaved: setListing,
    onDirty: (s, d) => setDirty((m) => ((m[s] ?? false) === d ? m : { ...m, [s]: d })),
    onTyping: (s, change) => setTyping((m) => ({ ...m, [s]: change })),
    goOn: (s) => {
      const next = LISTING_SECTIONS[LISTING_SECTIONS.indexOf(s) + 1];
      if (next) return open(next);
      ready.current?.scrollIntoView({ block: 'center', behavior: 'auto' });
      ready.current?.focus({ preventScroll: true });
    },
  }), [can.edit, isDraft, open]);

  const missing = listing.checklist.filter((c) => !c.done);
  const unsaved = LISTING_SECTIONS.filter((s) => dirty[s]);
  const label = (s: ListingSection) => sectionLabel(s, listing.category);
  const preview = { ...listing, ...typing.details, ...typing.pricing } as Listing;
  const status = LISTING_STATUS[listing.status];

  function publish() {
    if (unsaved[0]) {
      open(unsaved[0]);
      return notify(`Save your changes in ${label(unsaved[0])} first, so that customers see them.`, 'problem');
    }
    void actions.publish();
  }
  function onTabKey(e: KeyboardEvent) {
    const at = LISTING_SECTIONS.indexOf(section);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: LISTING_SECTIONS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    open(LISTING_SECTIONS[(to + LISTING_SECTIONS.length) % LISTING_SECTIONS.length]!, 'tab');
  }

  return (
    <>
      <PageHead eyebrow={`${categoryName(listing.category)} · ${listing.city}`} title={listing.name} back={{ href: vendorLinks.listings, label: 'Your listings' }}>
        <StatusPill tone={status.tone}>{status.label}</StatusPill>
        {listing.status === 'PUBLISHED' && <a href={publicHref(listing)} target="_blank" rel="noopener" className="button button--ghost button--small"><Icon name="eye" />View as a customer</a>}
      </PageHead>

      <div className="vd-editor">
        <section ref={ready} tabIndex={-1} className="vd-card vd-ready" data-live={listing.status === 'PUBLISHED' || undefined} aria-labelledby="ready-h">
          <h2 id="ready-h" className="vd-panel__title">
            {listing.status === 'PUBLISHED' ? 'Live on the marketplace' : listing.status === 'SUSPENDED' ? 'Suspended by the platform' : missing.length ? `${plural(missing.length, 'thing')} left before you can publish` : 'Ready to publish'}
          </h2>
          {listing.status === 'DRAFT' && <progress className="vd-progress" max={listing.checklist.length} value={listing.checklist.length - missing.length} aria-label="Checklist completed" />}
          {listing.status === 'DRAFT' && missing.length > 0 && (
            <ul className="vd-ready__list">
              {listing.checklist.map((c) => (
                <li key={c.key} data-done={c.done || undefined}>
                  {c.done ? <><Icon name="check" /><span>{c.label}</span>{' '}<span className="visually-hidden">Done</span></> : <button type="button" onClick={() => open(c.section)}>{c.label}</button>}
                </li>
              ))}
            </ul>
          )}
          {listing.status === 'PUBLISHED' && <p className="field-hint">Customers can find and book it. Changes you save are shown at once.</p>}
          {listing.status === 'SUSPENDED' && <p className="field-hint">Customers cannot see it. Contact the platform to have it reviewed.</p>}
          {listing.status === 'DRAFT' && missing.length === 0 && <p className="field-hint">Everything customers need is here. You can unpublish it at any time.</p>}
          {can.edit && (
            <div className="vd-ready__actions">
              {listing.status === 'DRAFT' && <button type="button" className="button button--primary button--block" disabled={missing.length > 0 || actions.busy} onClick={publish}>{actions.busy ? 'One moment…' : 'Publish'}</button>}
              {listing.status === 'PUBLISHED' && <button type="button" className="button button--ghost button--small" onClick={actions.askUnpublish}>Unpublish</button>}
              {listing.bookingCount === 0 && <button type="button" className="vd-remove" onClick={actions.askDelete}><Icon name="trash" />Delete listing</button>}
            </div>
          )}
        </section>

        <div className="vd-editor__main">
          <div ref={tabs} role="tablist" aria-label="Parts of this listing" className="vd-tabs" onKeyDown={onTabKey}>
            {LISTING_SECTIONS.map((s) => {
              const left = isDraft ? missing.filter((c) => c.section === s).length : 0;
              return (
                <button key={s} type="button" role="tab" id={`tab-${s}`} aria-selected={s === section} aria-controls={`panel-${s}`} tabIndex={s === section ? 0 : -1} className="vd-tab" onClick={() => open(s, 'tab')}>
                  {label(s)}{' '}
                  {dirty[s] ? <span className="vd-tab__dot"><span className="visually-hidden">not saved</span></span> : left > 0 ? <span className="vd-tab__left">{left}{' '}<span className="visually-hidden">to do</span></span> : isDraft ? <Icon name="check" /> : null}
                </button>
              );
            })}
          </div>
          {LISTING_SECTIONS.map((s) => (
            <div key={s} role="tabpanel" id={`panel-${s}`} aria-labelledby={`tab-${s}`} tabIndex={-1} className="vd-tabpanel" hidden={s !== section}>
              <Section section={s} listing={listing} editor={editor} />
            </div>
          ))}
        </div>

        <section className="vd-editor__preview" aria-labelledby="preview-h">
          <h2 id="preview-h" className="vd-label">How customers see it</h2>
          <ListingPreview listing={preview} />
        </section>
      </div>
      <UnsavedGuard dirty={unsaved.length > 0} />
      {actions.dialogs}
    </>
  );
}
