import { z } from 'zod';
import { isoDateTimeSchema, uuidSchema } from './common.js';
import { eventTypeSchema, quoteSchema, scheduleInputSchema, venueImageSchema } from './venue.js';

export const selectionListSchema = z.enum(['MAYBE', 'MY_CHOICES']);
export const putSelectionRequestSchema = z.object({ list: selectionListSchema }).strict();
export const venueIdParamsSchema = z.object({ venueId: uuidSchema }).strict();
export const idParamsSchema = z.object({ id: uuidSchema }).strict();
export const orgRequestParamsSchema = z.object({ orgId: uuidSchema, id: uuidSchema }).strict();

export const venueRefSchema = z.object({
  id: uuidSchema,
  slug: z.string(),
  name: z.string(),
  city: z.string(),
  country: z.string(),
  coverImage: venueImageSchema.nullable(),
  isDemo: z.boolean(),
});

export const selectionSchema = z.object({
  list: selectionListSchema,
  createdAt: isoDateTimeSchema,
  venue: venueRefSchema,
});

export const createBookingRequestSchema = scheduleInputSchema
  .extend({
    venueId: uuidSchema,
    eventType: eventTypeSchema,
    notes: z.string().trim().max(2000).optional(),
    /** The total the customer reviewed. Used only to detect price drift — never as the price. */
    expectedTotalMinor: z.number().int().nonnegative(),
  })
  .strict();

export const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_-]{16,128}$/;

export const BOOKING_REQUEST_STATUSES = ['PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN'] as const;
export const bookingRequestStatusSchema = z.enum(BOOKING_REQUEST_STATUSES);

export const bookingRequestSchema = z.object({
  id: uuidSchema,
  status: bookingRequestStatusSchema,
  venue: venueRefSchema,
  customer: z.object({ displayName: z.string(), email: z.string() }).optional(),
  startsAt: isoDateTimeSchema,
  endsAt: isoDateTimeSchema,
  timezone: z.string(),
  guestCount: z.number().int(),
  eventType: eventTypeSchema,
  notes: z.string().nullable(),
  quote: quoteSchema,
  createdAt: isoDateTimeSchema,
  respondedAt: isoDateTimeSchema.nullable(),
  declineReason: z.string().nullable(),
  bookingId: uuidSchema.nullable(),
  eventId: uuidSchema.nullable(),
});

export const declineRequestSchema = z.object({ reason: z.string().trim().max(500).optional() }).strict();

/** How to reach the business; only ever sent to a customer with a confirmed booking there. */
export const supplierContactSchema = z.object({ business: z.string(), email: z.string().nullable(), phone: z.string().nullable(), website: z.string().nullable() });
export type SupplierContact = z.infer<typeof supplierContactSchema>;

export const bookingSchema = z.object({
  id: uuidSchema,
  status: z.enum(['CONFIRMED', 'CANCELLED']),
  venue: venueRefSchema,
  startsAt: isoDateTimeSchema,
  endsAt: isoDateTimeSchema,
  timezone: z.string(),
  guestCount: z.number().int(),
  currency: z.string(),
  totalMinor: z.number().int(),
  depositMinor: z.number().int(),
  confirmedAt: isoDateTimeSchema,
  eventId: uuidSchema.nullable(),
  /** The customer's event (My Events) whose plan holds this booking; null when it belongs to none. */
  workspaceId: uuidSchema.nullable(),
  /** Why the business cancelled it, when it did. */
  cancelReason: z.string().nullable().optional(),
  contact: supplierContactSchema.nullable().optional(),
});

/** Planning modules that are specified but not yet implemented are reported honestly. */
export const planningModuleSchema = z.object({
  key: z.enum(['CHECKLIST', 'VENDORS', 'GUESTS', 'SCHEDULE', 'SEATING', 'BUDGET']),
  status: z.enum(['NOT_STARTED', 'NOT_AVAILABLE_YET']),
});

export const eventWorkspaceSchema = z.object({
  id: uuidSchema,
  title: z.string(),
  status: z.enum(['PLANNING', 'ARCHIVED']),
  eventType: eventTypeSchema,
  venue: venueRefSchema,
  startsAt: isoDateTimeSchema,
  endsAt: isoDateTimeSchema,
  timezone: z.string(),
  guestCount: z.number().int(),
  bookingId: uuidSchema,
  createdAt: isoDateTimeSchema,
  planningModules: z.array(planningModuleSchema),
});
