import { z } from 'zod';
import { AIRLINE, airportByCode } from '../catalog/airports.js';
import { CABINS, MAX_FLIGHT_PASSENGERS } from '../domain/flights.js';
import { isoDateTimeSchema, uuidSchema } from './common.js';
import { localDateSchema } from './venue.js';

export const airportCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((c) => airportByCode(c) !== undefined, 'Choose an airport from the list.');

export const flightSearchQuerySchema = z
  .object({
    from: airportCodeSchema,
    to: airportCodeSchema,
    departOn: localDateSchema,
    /** Left out for one way. */
    returnOn: localDateSchema.optional(),
    passengers: z.coerce.number().int().min(1).max(MAX_FLIGHT_PASSENGERS).default(1),
  })
  .strict()
  .refine((q) => q.from !== q.to, { path: ['to'], message: 'Choose a destination other than the departure airport.' })
  .refine((q) => !q.returnOn || q.returnOn >= q.departOn, { path: ['returnOn'], message: 'The return must be on or after the departure.' });
export type FlightSearch = z.infer<typeof flightSearchQuerySchema>;

/** An offer as the provider names it; the API looks it up and prices it again before anything is saved or booked. */
export const flightOfferIdSchema = z.string().min(1).max(600).regex(/^[A-Za-z0-9._~-]+$/, 'Search again and choose a flight.');

export const flightSegmentSchema = z.object({ flightNumber: z.string(), from: z.string(), to: z.string(), departsAt: isoDateTimeSchema, arrivesAt: isoDateTimeSchema });
/** One direction of a trip, with every flight it takes. */
export const flightJourneySchema = z.object({ from: z.string(), to: z.string(), departsAt: isoDateTimeSchema, arrivesAt: isoDateTimeSchema, segments: z.array(flightSegmentSchema).min(1) });
export type FlightJourney = z.infer<typeof flightJourneySchema>;

export const flightPriceSchema = z.object({
  currency: z.string(),
  fareMinor: z.number().int().min(0),
  discountPercent: z.number().int().min(0),
  discountMinor: z.number().int().min(0),
  taxesMinor: z.number().int().min(0),
  totalMinor: z.number().int().min(0),
});

const itinerary = {
  airline: z.literal(AIRLINE),
  /** true: made up for development and testing, and labelled so wherever it is shown. */
  sample: z.boolean(),
  cabin: z.enum(CABINS),
  passengers: z.number().int(),
  outbound: flightJourneySchema,
  inbound: flightJourneySchema.nullable(),
  price: flightPriceSchema,
};

export const flightOfferSchema = z.object({ id: flightOfferIdSchema, ...itinerary });
export type FlightOffer = z.infer<typeof flightOfferSchema>;

/** Whether flights can be searched here at all, and with what data. */
export const flightServiceSchema = z.object({
  available: z.boolean(),
  airline: z.literal(AIRLINE),
  sample: z.boolean(),
  discountPercent: z.number().int().min(0),
});
export type FlightService = z.infer<typeof flightServiceSchema>;

export const flightOffersSchema = z.object({ sample: z.boolean(), searchedAt: isoDateTimeSchema, offers: z.array(flightOfferSchema) });
export type FlightOffers = z.infer<typeof flightOffersSchema>;

export const createFlightBookingSchema = z
  .object({ workspaceId: uuidSchema, offerId: flightOfferIdSchema, expectedTotalMinor: z.number().int().min(0) })
  .strict();
export type CreateFlightBooking = z.infer<typeof createFlightBookingSchema>;

export const flightBookingSchema = z.object({
  id: uuidSchema,
  status: z.enum(['CONFIRMED', 'CANCELLED']),
  /** The airline's booking reference; one from the sample provider starts with TEST-. */
  reference: z.string(),
  ...itinerary,
  confirmedAt: isoDateTimeSchema,
  workspaceId: uuidSchema.nullable(),
  planItemId: uuidSchema.nullable(),
});
export type FlightBookingDto = z.infer<typeof flightBookingSchema>;
