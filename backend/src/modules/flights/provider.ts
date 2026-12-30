import type { Cabin, FlightJourney, FlightSearch } from '@event-platform/shared';

/** One ticket option as the airline offers it, priced per passenger, before the platform's partner discount. */
export interface ProviderOffer {
  /** Everything the provider needs to find this offer again. Letters, digits and . _ ~ - only. */
  id: string;
  cabin: Cabin;
  passengers: number;
  outbound: FlightJourney;
  inbound: FlightJourney | null;
  currency: string;
  farePerPassengerMinor: number;
  taxesPerPassengerMinor: number;
}

/**
 * The connection to the airline. Everything else on the platform only knows this interface, so connecting
 * Ethiopian Airlines' own service means writing one class (see ethiopian-airlines.md). Its steps
 * match those of the airline industry's NDC interface: AirShopping, OfferPrice, OrderCreate, OrderCancel.
 *
 * A method that throws means "the airline did not answer"; nothing is saved then. Implementations set
 * their own timeouts and keep credentials in the environment.
 */
export interface FlightProvider {
  /** Stored with every booking. */
  readonly name: string;
  /** true: made-up flights for development and testing. They are labelled, and refused in production. */
  readonly sample: boolean;
  search(query: FlightSearch): Promise<ProviderOffer[]>;
  /** The offer as it stands now, or null once it is no longer sold. Asked again before anything is saved or booked. */
  price(offerId: string): Promise<ProviderOffer | null>;
  /** Books the offer. The same key always gives the same order: a retry must never buy a second ticket. */
  book(offerId: string, idempotencyKey: string): Promise<{ reference: string }>;
  /** Cancels an order; cancelling one that is cancelled already succeeds. */
  cancel(reference: string): Promise<void>;
}
