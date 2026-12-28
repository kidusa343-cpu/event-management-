'use client';

import { POLICY_SUGGESTIONS, VENUE_SUGGESTIONS, type VendorListing, type VenueListing } from '@event-platform/shared';
import { vendorTerms, venueTerms, type TermsDraft } from '@/lib/listing-draft';
import type { FieldErrors } from '@/lib/form';
import { Panel, SectionForm, useSectionForm, type EditorHandle } from './editor-form';
import { ChipsField, TextArea } from './fields';

function Terms({ d, set, errors, conditions, suggestions }: { d: TermsDraft; set: <K extends keyof TermsDraft>(key: K, value: TermsDraft[K]) => void; errors: FieldErrors; conditions: string | undefined; suggestions: readonly string[] }) {
  return (
    <>
      <Panel title="If plans change" hint="Customers read this before they book.">
        <TextArea label="Cancellation terms" placeholder="Free cancellation up to 30 days before. After that the deposit is kept." value={d.cancellationPolicy} maxLength={1000} rows={4} error={errors['cancellationPolicy']} onChange={(v) => set('cancellationPolicy', v)} />
      </Panel>
      <Panel title="Booking conditions">
        <ChipsField label="Conditions" hint="One short line each." placeholder="Add your own" value={d.conditions} max={15} maxLength={240} suggestions={suggestions} error={conditions} onChange={(v) => set('conditions', v)} />
      </Panel>
    </>
  );
}

export function VendorTerms({ listing, editor }: { listing: VendorListing; editor: EditorHandle }) {
  const state = useSectionForm({ listing, section: 'terms', editor, ...vendorTerms });
  return (
    <SectionForm label="Terms" editor={editor} last state={state}>
      <Terms d={state.draft} set={state.set} errors={state.errors} conditions={state.errors['policies']} suggestions={POLICY_SUGGESTIONS} />
    </SectionForm>
  );
}

export function VenueTerms({ listing, editor }: { listing: VenueListing; editor: EditorHandle }) {
  const state = useSectionForm({ listing, section: 'terms', editor, ...venueTerms });
  return (
    <SectionForm label="Terms" editor={editor} last state={state}>
      <Terms d={state.draft} set={state.set} errors={state.errors} conditions={state.errors['bookingConditions']} suggestions={[...VENUE_SUGGESTIONS.conditions, ...POLICY_SUGGESTIONS]} />
    </SectionForm>
  );
}
