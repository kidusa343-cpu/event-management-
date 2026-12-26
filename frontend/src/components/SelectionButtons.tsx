'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { SelectionList } from '@event-platform/shared';
import { usePlanning } from '@/components/planning/PlanningContext';
import { api, userMessageFor } from '@/lib/api-client';

interface Props {
  venueId: string;
  slug: string;
  initial: SelectionList | null;
  signedIn: boolean;
}

const LABELS: Record<SelectionList, string> = { MAYBE: 'Maybe', MY_CHOICES: 'My Choices' };

/** Save a venue to "Maybe" or "My Choices". Saving never reserves the venue. */
export function SelectionButtons(props: Props) {
  // While planning an event, the event's own My Choices and Maybe are the ones that count.
  if (usePlanning()) return null;
  return <AccountSelectionButtons {...props} />;
}

function AccountSelectionButtons({ venueId, slug, initial, signedIn }: Props) {
  const [list, setList] = useState<SelectionList | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!signedIn) {
    return (
      <Link className="button button--ghost" href={`/login?next=${encodeURIComponent(`/venues/${slug}`)}`}>
        Sign in to save this venue
      </Link>
    );
  }

  async function toggle(target: SelectionList) {
    if (busy) return;
    const previous = list;
    const next = list === target ? null : target;
    setBusy(true);
    setError(null);
    setList(next);
    try {
      if (next) await api.saveSelection(venueId, next);
      else await api.removeSelection(venueId);
    } catch (e) {
      setList(previous);
      setError(userMessageFor(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="selection-buttons">
      <div className="selection-buttons__row" role="group" aria-label="Save this venue">
        {(['MAYBE', 'MY_CHOICES'] as const).map((l) => (
          <button key={l} type="button" className="chip" aria-pressed={list === l} disabled={busy} onClick={() => toggle(l)}>
            {LABELS[l]}
          </button>
        ))}
      </div>
      <p role="status" className="field-hint">
        {list ? `Saved to ${LABELS[list]}. ` : ''}Saving a venue does not reserve it.
      </p>
      {error && <p role="alert" className="field-error">{error}</p>}
    </div>
  );
}
