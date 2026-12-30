'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FlightBookingDto, FlightOffer } from '@event-platform/shared';
import { usePlanning } from '@/components/planning/PlanningContext';
import { AddToWorkspace } from '@/components/workspace/AddToWorkspace';
import { ApiError, api, newIdempotencyKey, userMessageFor } from '@/lib/api-client';
import { cityOf } from '@/lib/flights';
import { myPlanningHref } from '@/lib/planning';
import { formatPrice } from '@/lib/vendor-format';

/** The server's own words where they say more than ours: the airline did not answer, or the flight is booked already. */
function messageFor(e: unknown): string {
  if (!(e instanceof ApiError)) return userMessageFor(e);
  if (e.code === 'PRICE_CHANGED') return 'The price has changed since you searched. The new price is shown now: please check it and book again.';
  if (e.code === 'CONFLICT' || e.code === 'SERVICE_UNAVAILABLE' || e.code === 'INVALID_STATE_TRANSITION') return e.message;
  return userMessageFor(e);
}

/** Save an offer to the event, or book it at once. What was made up for testing is never called a booking. */
export function FlightOfferActions({ offer }: { offer: FlightOffer }) {
  const plan = usePlanning()!;
  const router = useRouter();
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState<FlightBookingDto | null>(null);
  const planned = plan.planned.find((p) => p.offerId === offer.id);
  const { currency, totalMinor } = offer.price;

  if (booked && planned?.booked !== false) {
    return (
      <div className="flight__done" role="status" data-testid="flight-booked">
        <p><strong>{booked.sample ? 'Test booking made' : 'Booked'} ✓</strong> Reference {booked.reference}.</p>
        <p className="field-hint">{booked.sample ? 'Nothing was bought and no ticket exists.' : 'Your flight is confirmed.'} It is in My Choices for {plan.name}.</p>
        <Link prefetch={false} href={myPlanningHref(plan.id)} className="button button--primary button--small">See it in My Planning</Link>
      </div>
    );
  }

  async function book() {
    setBusy(true);
    setError(null);
    try {
      setBooked(await api.bookFlight({ workspaceId: plan.id, offerId: offer.id, expectedTotalMinor: totalMinor }, key));
      setKey(newIdempotencyKey());
      router.refresh();
    } catch (e) {
      setError(messageFor(e));
      // Only a refusal is a new start; after anything else the same key makes a retry the same booking.
      if (e instanceof ApiError && (e.code === 'PRICE_CHANGED' || e.code === 'NOT_AVAILABLE' || e.code === 'CONFLICT')) {
        setKey(newIdempotencyKey());
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flight__actions">
      <AddToWorkspace target={{ source: 'FLIGHT', offerId: offer.id }} name={`${offer.sample ? 'Sample flight' : 'Flight'} to ${cityOf(offer.outbound.to)}`} category="TRANSPORTATION" photo={null} href="" />
      {plan.canDecide && !planned?.booked && (
        <>
          <button type="button" className="button button--secondary button--block" disabled={busy} onClick={() => void book()}>
            {busy ? 'One moment…' : offer.sample ? 'Make a test booking' : `Book for ${formatPrice(totalMinor, currency)}`}
          </button>
          <p className="field-hint">{offer.sample ? 'For testing: nothing is bought and no ticket is issued.' : `Confirmed at once and added to My Choices for ${plan.name}.`}</p>
        </>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}
