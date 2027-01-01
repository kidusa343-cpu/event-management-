import { z } from 'zod';
import {
  CONTACT_GROUPS,
  GUEST_INVITATION_STATUSES,
  GUEST_RSVPS,
  IDEA_KINDS,
  IDEA_STATUSES,
  INVITABLE_ROLES,
  INVITATION_CHANNELS,
  LISTING_STATES,
  LOCATION_KINDS,
  MAX_CONTACTS,
  MANUAL_RECORD_KINDS,
  NOTIFICATION_KINDS,
  PLAN_CATEGORIES,
  PLAN_ITEM_SOURCES,
  PLAN_ITEM_STATUSES,
  PRICE_STATUSES,
  RECORD_KINDS,
  SCHEDULE_KINDS,
  SUGGESTION_KINDS,
  SUGGESTION_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  WORKSPACE_ACTIONS,
  WORKSPACE_EVENT_TYPES,
  WORKSPACE_ROLES,
} from '../catalog/workspace.js';
import { COMPLETION_KINDS } from '../domain/checklist.js';
import { isoDateTimeSchema, uuidSchema } from './common.js';
import { localDateSchema, scheduleInputSchema, venueImageSchema } from './venue.js';
import { vendorOptionSlugSchema } from './vendor.js';
import { bookingPeriodSchema, periodScheduleSchema } from './booking-periods.js';
import { flightOfferIdSchema } from './flight.js';

// ── Primitives ─────────────────────────────────────────────────────────────────────────────

export const workspaceEventTypeSchema = z.enum(WORKSPACE_EVENT_TYPES);
export const locationKindSchema = z.enum(LOCATION_KINDS);
export const planCategorySchema = z.enum(PLAN_CATEGORIES);
export const workspaceRoleSchema = z.enum(WORKSPACE_ROLES);
export const invitableRoleSchema = z.enum(INVITABLE_ROLES);
export const workspaceActionSchema = z.enum(WORKSPACE_ACTIONS);
export const planItemStatusSchema = z.enum(PLAN_ITEM_STATUSES);
export const planItemSourceSchema = z.enum(PLAN_ITEM_SOURCES);
export const priceStatusSchema = z.enum(PRICE_STATUSES);
export const listingStateSchema = z.enum(LISTING_STATES);
export const scheduleKindSchema = z.enum(SCHEDULE_KINDS);
export const taskStatusSchema = z.enum(TASK_STATUSES);
export const taskPrioritySchema = z.enum(TASK_PRIORITIES);
export const ideaStatusSchema = z.enum(IDEA_STATUSES);
export const ideaKindSchema = z.enum(IDEA_KINDS);
export const guestRsvpSchema = z.enum(GUEST_RSVPS);
export const guestInvitationStatusSchema = z.enum(GUEST_INVITATION_STATUSES);
export const suggestionKindSchema = z.enum(SUGGESTION_KINDS);
export const suggestionStatusSchema = z.enum(SUGGESTION_STATUSES);
export const recordKindSchema = z.enum(RECORD_KINDS);
export const notificationKindSchema = z.enum(NOTIFICATION_KINDS);

/** Optimistic concurrency: every change names the version it was made against. */
export const versionSchema = z.number().int().min(1);
export const currencyCodeSchema = z.string().regex(/^[A-Z]{3}$/, 'Use a three-letter currency code');
/** Stored as a 32-bit integer of minor units, like every other amount on the platform. */
export const amountMinorSchema = z.number().int().min(0).max(2_000_000_000);

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

/** A photo already published on the marketplace: bundled (/venues/**, /vendors/**) or uploaded by a business (/photos/<id>). */
export const marketplaceImagePathSchema = z
  .string()
  .max(300)
  .regex(/^\/((venues|vendors)\/[A-Za-z0-9_\-/]+\.(jpe?g|png|webp)|photos\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/, 'Only marketplace photos can be used')
  .refine((p) => !p.includes('//') && !p.split('/').includes('..'), 'Only marketplace photos can be used');

/** A marketplace page the customer came from, e.g. /vendors/meridian-chauffeurs/rolls-royce-ghost. */
export const marketplaceHrefSchema = z
  .string()
  .max(300)
  .regex(/^\/(venues|vendors)\/[a-z0-9-]+(\/[a-z0-9-]+)?$/, 'Only marketplace pages can be linked');

export const httpsUrlSchema = z
  .url({ protocol: /^https$/, message: 'Use an https:// link' })
  .max(2000);

export const phoneNumberSchema = z
  .string()
  .trim()
  .max(24)
  .regex(/^\+?[0-9 ()-]+$/, 'Use digits, spaces and + only')
  .refine((v) => v.replace(/\D/g, '').length >= 7, 'The phone number is too short');

// ── Workspace ──────────────────────────────────────────────────────────────────────────────

const workspaceFields = {
  name: text(120),
  eventType: workspaceEventTypeSchema,
  /** Shown instead of the type's name for custom events, e.g. "Graduation hike". */
  customTypeLabel: optionalText(60),
  locationKind: locationKindSchema,
  /** Optional detail, never required — "Other place" does not ask where. */
  locationNote: optionalText(200),
  startDate: localDateSchema.nullable().optional(),
  endDate: localDateSchema.nullable().optional(),
  guestEstimate: z.number().int().min(1).max(100_000).nullable().optional(),
  budgetMinor: amountMinorSchema.nullable().optional(),
  currency: currencyCodeSchema,
  coverImage: marketplaceImagePathSchema.nullable().optional(),
  description: optionalText(2000),
};

const datesInOrder = (v: { startDate?: string | null | undefined; endDate?: string | null | undefined }) =>
  !v.startDate || !v.endDate || v.endDate >= v.startDate;
const DATE_ORDER = { message: 'The end date must be on or after the start date', path: ['endDate'] };

export const createWorkspaceSchema = z
  .object({
    ...workspaceFields,
    locationKind: workspaceFields.locationKind.default('UNDECIDED'),
    currency: workspaceFields.currency.default('ETB'),
  })
  .strict()
  .refine(datesInOrder, DATE_ORDER);
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

export const updateWorkspaceSchema = z
  .object({
    name: workspaceFields.name.optional(),
    eventType: workspaceFields.eventType.optional(),
    customTypeLabel: workspaceFields.customTypeLabel,
    locationKind: workspaceFields.locationKind.optional(),
    locationNote: workspaceFields.locationNote,
    startDate: workspaceFields.startDate,
    endDate: workspaceFields.endDate,
    guestEstimate: workspaceFields.guestEstimate,
    budgetMinor: workspaceFields.budgetMinor,
    currency: workspaceFields.currency.optional(),
    coverImage: workspaceFields.coverImage,
    description: workspaceFields.description,
    version: versionSchema,
  })
  .strict()
  .refine(datesInOrder, DATE_ORDER);
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;

export const workspaceListQuerySchema = z.object({ status: z.enum(['ACTIVE', 'ARCHIVED']).default('ACTIVE') }).strict();
export const workspaceIdParamsSchema = z.object({ workspaceId: uuidSchema }).strict();
export const workspaceChildParamsSchema = z.object({ workspaceId: uuidSchema, id: uuidSchema }).strict();
export const versionBodySchema = z.object({ version: versionSchema }).strict();

// ── Plan items ─────────────────────────────────────────────────────────────────────────────

const quantitiesSchema = z
  .object({
    guests: z.number().int(),
    hours: z.number().int(),
    days: z.number().int(),
    items: z.number().int(),
    trips: z.number().int(),
    rooms: z.number().int(),
    nights: z.number().int(),
  })
  .partial()
  .strict();

export const vendorConfigurationSchema = z
  .object({
    packageId: uuidSchema.nullable().optional(),
    quantities: quantitiesSchema.optional(),
    extras: z.array(z.object({ id: uuidSchema, quantity: z.number().int().min(1).max(100_000) }).strict()).max(30).optional(),
  })
  .strict();
export type VendorConfiguration = z.infer<typeof vendorConfigurationSchema>;

/** A venue is priced only once date, times and guests are known; until then it awaits confirmation. */
export const venueConfigurationSchema = z
  .object({
    /** Date + period (Morning, Lunch, Dinner, Full Day). Older plans may hold exact start/end times. */
    schedule: z.union([periodScheduleSchema, scheduleInputSchema.strict()]).nullable().optional(),
  })
  .strict();
export type VenueConfiguration = z.infer<typeof venueConfigurationSchema>;

const itemCommon = {
  status: planItemStatusSchema.default('SAVED'),
  notes: optionalText(2000),
};

/**
 * What to add. Listings are referenced, never described: the API looks the listing up and prices it
 * from its own published data — the client never sends a price for a listing.
 */
export const addPlanItemSchema = z.discriminatedUnion('source', [
  z
    .object({ source: z.literal('VENUE'), venueId: uuidSchema, ...venueConfigurationSchema.shape, ...itemCommon })
    .strict(),
  z
    .object({
      source: z.literal('VENDOR_OPTION'),
      vendorSlug: z.string().min(1).max(120),
      optionSlug: vendorOptionSlugSchema,
      ...vendorConfigurationSchema.shape,
      ...itemCommon,
    })
    .strict(),
  /** One of the airline's offers; flights are listed with the event's transport. */
  z.object({ source: z.literal('FLIGHT'), offerId: flightOfferIdSchema, ...itemCommon }).strict(),
  z
    .object({
      source: z.literal('CUSTOM'),
      category: planCategorySchema,
      title: text(140),
      subtitle: optionalText(200),
      /** The customer's own figure for something arranged outside the platform; null = not known yet. */
      amountMinor: amountMinorSchema.nullable().optional(),
      currency: currencyCodeSchema.optional(),
      ...itemCommon,
    })
    .strict(),
]);
export type AddPlanItemInput = z.infer<typeof addPlanItemSchema>;

export const updatePlanItemSchema = z
  .object({
    version: versionSchema,
    status: planItemStatusSchema.optional(),
    notes: optionalText(2000),
    /** Listing configuration (vendor package/quantities/extras, or venue schedule). */
    vendor: vendorConfigurationSchema.optional(),
    venue: venueConfigurationSchema.optional(),
    /** Custom items only. */
    title: text(140).optional(),
    subtitle: optionalText(200),
    amountMinor: amountMinorSchema.nullable().optional(),
    currency: currencyCodeSchema.optional(),
    /** Venue items: link one of the owner's own confirmed bookings of this venue (null unlinks). */
    bookingId: uuidSchema.nullable().optional(),
  })
  .strict();
export type UpdatePlanItemInput = z.infer<typeof updatePlanItemSchema>;

/** Replace a chosen item with another one in the same category: the old one goes back to saved. */
export const replacePlanItemSchema = z.object({ replacementId: uuidSchema, version: versionSchema }).strict();

// ── Schedule ───────────────────────────────────────────────────────────────────────────────

const scheduleFields = {
  title: text(140),
  kind: scheduleKindSchema,
  startsAt: isoDateTimeSchema,
  endsAt: isoDateTimeSchema.nullable().optional(),
  allDay: z.boolean().optional(),
  location: optionalText(200),
  notes: optionalText(2000),
  itemId: uuidSchema.nullable().optional(),
  remindAt: isoDateTimeSchema.nullable().optional(),
};
const timesInOrder = (v: { startsAt?: string | undefined; endsAt?: string | null | undefined }) =>
  !v.startsAt || !v.endsAt || Date.parse(v.endsAt) > Date.parse(v.startsAt);
const TIME_ORDER = { message: 'The end must be after the start', path: ['endsAt'] };

export const createScheduleEntrySchema = z.object(scheduleFields).strict().refine(timesInOrder, TIME_ORDER);
export type CreateScheduleEntryInput = z.infer<typeof createScheduleEntrySchema>;
export const updateScheduleEntrySchema = z
  .object({ ...z.object(scheduleFields).partial().shape, version: versionSchema })
  .strict()
  .refine(timesInOrder, TIME_ORDER);
export type UpdateScheduleEntryInput = z.infer<typeof updateScheduleEntrySchema>;

// ── Tasks ──────────────────────────────────────────────────────────────────────────────────

const taskFields = {
  title: text(200),
  notes: optionalText(2000),
  dueDate: localDateSchema.nullable().optional(),
  remindAt: isoDateTimeSchema.nullable().optional(),
  priority: taskPrioritySchema.optional(),
  assigneeId: uuidSchema.nullable().optional(),
  category: planCategorySchema.nullable().optional(),
};
export const createTaskSchema = z.object({ ...taskFields, parentId: uuidSchema.nullable().optional() }).strict();
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export const updateTaskSchema = z
  .object({ ...z.object(taskFields).partial().shape, status: taskStatusSchema.optional(), version: versionSchema })
  .strict();
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export const addSuggestedTasksSchema = z.object({ keys: z.array(z.string().min(1).max(60)).min(1).max(30) }).strict();

// ── Ideas ──────────────────────────────────────────────────────────────────────────────────

const ideaCommon = {
  title: optionalText(140),
  note: optionalText(2000),
  category: planCategorySchema.nullable().optional(),
  collectionId: uuidSchema.nullable().optional(),
  status: ideaStatusSchema.optional(),
  sourceHref: marketplaceHrefSchema.nullable().optional(),
};
export const createIdeaSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('MARKETPLACE_PHOTO'), imageUrl: marketplaceImagePathSchema, ...ideaCommon }).strict(),
  z.object({ kind: z.literal('UPLOAD'), fileId: uuidSchema, ...ideaCommon }).strict(),
  z.object({ kind: z.literal('LINK'), linkUrl: httpsUrlSchema, ...ideaCommon }).strict(),
  z.object({ kind: z.literal('NOTE'), ...ideaCommon, note: text(2000) }).strict(),
]);
export type CreateIdeaInput = z.infer<typeof createIdeaSchema>;
export const updateIdeaSchema = z.object({ ...z.object(ideaCommon).partial().shape, version: versionSchema }).strict();
export type UpdateIdeaInput = z.infer<typeof updateIdeaSchema>;
export const createCollectionSchema = z.object({ name: text(80) }).strict();

// ── Guests ─────────────────────────────────────────────────────────────────────────────────

const guestFields = {
  name: text(120),
  email: z.email().max(254).nullable().optional(),
  phone: phoneNumberSchema.nullable().optional(),
  group: optionalText(60),
  invitationStatus: guestInvitationStatusSchema.optional(),
  rsvp: guestRsvpSchema.optional(),
  plusOnes: z.number().int().min(0).max(20).optional(),
  dietary: optionalText(300),
  notes: optionalText(1000),
};
export const createGuestSchema = z.object(guestFields).strict();
export type CreateGuestInput = z.infer<typeof createGuestSchema>;
export const updateGuestSchema = z.object({ ...z.object(guestFields).partial().shape, version: versionSchema }).strict();
export type UpdateGuestInput = z.infer<typeof updateGuestSchema>;
/** What a planner sends after choosing people from their contacts: these people, and nothing else about them. */
export const addContactsSchema = z
  .object({
    contacts: z
      .array(z.object({ name: text(120), phone: phoneNumberSchema.nullable(), group: z.enum(CONTACT_GROUPS) }).strict())
      .min(1)
      .max(MAX_CONTACTS),
  })
  .strict();
export type AddContactsInput = z.infer<typeof addContactsSchema>;
/** `already`: names that were left out because they are on the list. */
export const contactsAddedSchema = z.object({ added: z.number().int(), already: z.array(z.string()) });
export const importGuestsSchema = z.object({ csv: z.string().min(1).max(90_000) }).strict();

// ── People ─────────────────────────────────────────────────────────────────────────────────

export const invitationChannelSchema = z.enum(INVITATION_CHANNELS);
export const createInvitationSchema = z.discriminatedUnion('channel', [
  /** Someone who already has an account, found by their email address. */
  z.object({ channel: z.literal('ACCOUNT'), email: z.email().max(254), role: invitableRoleSchema }).strict(),
  /** A phone number: the API records it and returns a link to send; it does not send SMS. */
  z.object({ channel: z.literal('PHONE'), phone: phoneNumberSchema, role: invitableRoleSchema }).strict(),
  z.object({ channel: z.literal('LINK'), role: invitableRoleSchema }).strict(),
]);
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
/** Accept with the secret link token, or — for an invitation addressed to your account — by its id. */
export const acceptInvitationSchema = z.union([
  z.object({ token: z.string().min(20).max(200) }).strict(),
  z.object({ invitationId: uuidSchema }).strict(),
]);
export const myInvitationSchema = z.object({
  id: uuidSchema,
  workspaceId: uuidSchema,
  workspaceName: z.string(),
  role: invitableRoleSchema,
  invitedBy: z.string(),
  expiresAt: isoDateTimeSchema,
});
export const updateMemberSchema = z.object({ role: invitableRoleSchema }).strict();

// ── Suggestions ────────────────────────────────────────────────────────────────────────────

/** What approving would change. Nothing here books or pays for anything. */
export const suggestionProposalSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('ADD_ITEM'),
      item: addPlanItemSchema.refine((i) => i.source !== 'FLIGHT', { message: 'Flights are saved or booked from the event itself.' }),
    })
    .strict(),
  /** Choose an item already saved in the plan (e.g. an admin's saved alternative). */
  z.object({ type: z.literal('SELECT_ITEM'), itemId: uuidSchema }).strict(),
  z.object({ type: z.literal('REMOVE_ITEM'), itemId: uuidSchema }).strict(),
  z.object({ type: z.literal('SCHEDULE_ENTRY'), entry: createScheduleEntrySchema }).strict(),
  z.object({ type: z.literal('TASK'), task: createTaskSchema }).strict(),
  z.object({ type: z.literal('BUDGET'), budgetMinor: amountMinorSchema, currency: currencyCodeSchema }).strict(),
  z.object({ type: z.literal('IDEA'), ideaId: uuidSchema }).strict(),
]);
export type SuggestionProposal = z.infer<typeof suggestionProposalSchema>;

export const createSuggestionSchema = z
  .object({
    kind: suggestionKindSchema,
    title: text(140),
    description: optionalText(4000),
    reason: optionalText(2000),
    proposal: suggestionProposalSchema.nullable().optional(),
    attachmentIds: z.array(uuidSchema).max(10).optional(),
  })
  .strict();
export type CreateSuggestionInput = z.infer<typeof createSuggestionSchema>;

/** The author revises a pending suggestion or answers "changes requested"; it goes back to pending. */
export const reviseSuggestionSchema = z
  .object({
    title: text(140).optional(),
    description: optionalText(4000),
    reason: optionalText(2000),
    proposal: suggestionProposalSchema.nullable().optional(),
    version: versionSchema,
  })
  .strict();

export const SUGGESTION_DECISIONS = ['APPROVE', 'DECLINE', 'REQUEST_CHANGES'] as const;
export const decideSuggestionSchema = z
  .object({ decision: z.enum(SUGGESTION_DECISIONS), note: optionalText(2000), version: versionSchema })
  .strict();
export const createCommentSchema = z.object({ body: text(2000) }).strict();
export const suggestionListQuerySchema = z.object({ status: suggestionStatusSchema.optional() }).strict();

// ── Records, notifications ─────────────────────────────────────────────────────────────────

export const createRecordSchema = z
  .object({
    kind: z.enum(MANUAL_RECORD_KINDS),
    title: text(140),
    note: optionalText(4000),
    date: localDateSchema.nullable().optional(),
    fileId: uuidSchema.nullable().optional(),
    itemId: uuidSchema.nullable().optional(),
  })
  .strict();
export type CreateRecordInput = z.infer<typeof createRecordSchema>;

export const notificationPreferencesSchema = z.object(
  Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k, z.boolean()])) as Record<(typeof NOTIFICATION_KINDS)[number], z.ZodBoolean>,
);
export const updateNotificationPreferencesSchema = notificationPreferencesSchema.partial().strict();
export const notificationListQuerySchema = z
  .object({ unread: z.enum(['true', 'false']).transform((v) => v === 'true').optional() })
  .strict();

// ── Responses ──────────────────────────────────────────────────────────────────────────────

export const personSchema = z.object({ id: uuidSchema, displayName: z.string() });

export const priceLineSchema = z.object({
  kind: z.enum(['BASE', 'EXTRA', 'FEE', 'DISCOUNT', 'TAX', 'CUSTOM', 'BOOKED']),
  label: z.string(),
  detail: z.string().nullable(),
  amountMinor: z.number().int(),
});
export const itemPriceSchema = z.object({
  status: priceStatusSchema,
  currency: z.string().nullable(),
  lines: z.array(priceLineSchema),
  totalMinor: z.number().int().nullable(),
  /** When this price was taken from the listing (or agreed). */
  pricedAt: isoDateTimeSchema.nullable(),
  /** Why the price is awaiting confirmation, in words. */
  note: z.string().nullable(),
});

export const planItemSchema = z.object({
  id: uuidSchema,
  category: planCategorySchema,
  status: planItemStatusSchema,
  source: planItemSourceSchema,
  title: z.string(),
  subtitle: z.string().nullable(),
  /** e.g. the vendor's or venue's name. */
  providerName: z.string().nullable(),
  image: venueImageSchema.nullable(),
  /** Marketplace page of the listing, when it still exists. */
  href: z.string().nullable(),
  vendor: vendorConfigurationSchema.nullable(),
  venue: venueConfigurationSchema.nullable(),
  /** Only on flights: the offer it was saved from, and whether it was made up for testing. */
  flight: z.object({ offerId: flightOfferIdSchema, sample: z.boolean() }).optional(),
  price: itemPriceSchema,
  listingState: listingStateSchema,
  /** The listing's current price, when it differs from the saved one and awaits the owner's acceptance. */
  pendingPrice: itemPriceSchema.nullable(),
  notes: z.string().nullable(),
  booking: z
    .object({
      id: uuidSchema,
      kind: z.enum(['VENUE', 'VENDOR', 'FLIGHT']),
      status: z.string(),
      totalMinor: z.number().int(),
      currency: z.string(),
      /** When it is booked, e.g. "Sat 20 Mar 2027 · Dinner" or "20–22 Mar 2027". */
      label: z.string(),
      period: bookingPeriodSchema.nullable(),
    })
    .nullable(),
  /** What the listing says about the chosen option: package inclusions, vehicle facts, venue capacity… */
  details: z.array(z.string()),
  /** Where the supplier is (venue address/city, vendor city). */
  location: z.string().nullable(),
  addedBy: personSchema.nullable(),
  version: z.number().int(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type PlanItem = z.infer<typeof planItemSchema>;

export const currencyTotalsSchema = z.object({
  currency: z.string(),
  listedMinor: z.number().int(),
  extrasMinor: z.number().int(),
  customMinor: z.number().int(),
  bookedMinor: z.number().int(),
  totalMinor: z.number().int(),
});
export const budgetSummarySchema = z.object({
  selected: z.array(currencyTotalsSchema),
  awaitingCount: z.number().int(),
  unavailableCount: z.number().int(),
  saved: z.object({ count: z.number().int(), totals: z.array(z.object({ currency: z.string(), totalMinor: z.number().int() })) }),
  budget: z
    .object({ currency: z.string(), amountMinor: z.number().int(), remainingMinor: z.number().int().nullable(), over: z.boolean() })
    .nullable(),
});
export type BudgetSummaryDto = z.infer<typeof budgetSummarySchema>;

export const memberSchema = z.object({
  userId: uuidSchema,
  displayName: z.string(),
  email: z.string(),
  role: workspaceRoleSchema,
  joinedAt: isoDateTimeSchema,
});
export type WorkspaceMember = z.infer<typeof memberSchema>;

export const workspaceSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  eventType: workspaceEventTypeSchema,
  customTypeLabel: z.string().nullable(),
  locationKind: locationKindSchema,
  locationNote: z.string().nullable(),
  startDate: localDateSchema.nullable(),
  endDate: localDateSchema.nullable(),
  guestEstimate: z.number().int().nullable(),
  budgetMinor: z.number().int().nullable(),
  currency: z.string(),
  description: z.string().nullable(),
  /** Explicit cover, else the photo of the first chosen item, else null (the UI shows a type illustration). */
  cover: venueImageSchema.nullable(),
  coverImage: z.string().nullable(),
  status: z.enum(['ACTIVE', 'ARCHIVED']),
  role: workspaceRoleSchema,
  actions: z.array(workspaceActionSchema),
  owner: personSchema,
  version: z.number().int(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type Workspace = z.infer<typeof workspaceSchema>;

export const progressSchema = z.object({
  steps: z.array(z.object({ key: z.enum(['date', 'place', 'services', 'budget', 'guests', 'tasks']), done: z.boolean() })),
  done: z.number().int(),
  total: z.number().int(),
});

export const workspaceCardSchema = workspaceSchema.extend({
  progress: progressSchema,
  preview: z.array(z.object({ title: z.string(), category: planCategorySchema, image: venueImageSchema.nullable() })),
  selectedCount: z.number().int(),
  /** When the signed-in person last changed something in this event (its My Planning opens first). */
  lastPlannedAt: isoDateTimeSchema.nullable().optional(),
  memberCount: z.number().int(),
});
export type WorkspaceCard = z.infer<typeof workspaceCardSchema>;

export const scheduleEntrySchema = z.object({
  id: uuidSchema,
  title: z.string(),
  kind: scheduleKindSchema,
  startsAt: isoDateTimeSchema,
  endsAt: isoDateTimeSchema.nullable(),
  allDay: z.boolean(),
  location: z.string().nullable(),
  notes: z.string().nullable(),
  itemId: uuidSchema.nullable(),
  remindAt: isoDateTimeSchema.nullable(),
  version: z.number().int(),
});
export type ScheduleEntry = z.infer<typeof scheduleEntrySchema>;

export const taskSchema = z.object({
  id: uuidSchema,
  parentId: uuidSchema.nullable(),
  title: z.string(),
  notes: z.string().nullable(),
  status: taskStatusSchema,
  priority: taskPrioritySchema,
  dueDate: localDateSchema.nullable(),
  remindAt: isoDateTimeSchema.nullable(),
  assignee: personSchema.nullable(),
  category: planCategorySchema.nullable(),
  /** A recommendation for this kind of event (see RECOMMENDATIONS); null for the customer's own items. */
  suggestedKey: z.string().nullable(),
  /** What ticked a recommendation off by itself: a booking, a choice, the guest list or the budget. */
  completedBy: z.object({ kind: z.enum(COMPLETION_KINDS), names: z.array(z.string()) }).nullable(),
  completedAt: isoDateTimeSchema.nullable(),
  version: z.number().int(),
  createdAt: isoDateTimeSchema,
});
export type Task = z.infer<typeof taskSchema>;

export const ideaSchema = z.object({
  id: uuidSchema,
  kind: ideaKindSchema,
  title: z.string().nullable(),
  note: z.string().nullable(),
  /** A marketplace path or the API path of an uploaded image. */
  imageUrl: z.string().nullable(),
  linkUrl: z.string().nullable(),
  sourceHref: z.string().nullable(),
  category: planCategorySchema.nullable(),
  collectionId: uuidSchema.nullable(),
  status: ideaStatusSchema,
  author: personSchema.nullable(),
  version: z.number().int(),
  createdAt: isoDateTimeSchema,
});
export type Idea = z.infer<typeof ideaSchema>;
export const collectionSchema = z.object({ id: uuidSchema, name: z.string(), ideaCount: z.number().int() });

export const guestSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  group: z.string().nullable(),
  invitationStatus: guestInvitationStatusSchema,
  rsvp: guestRsvpSchema,
  plusOnes: z.number().int(),
  dietary: z.string().nullable(),
  notes: z.string().nullable(),
  /** Key of the guest's own invitation link; null for members who may not invite guests. */
  inviteToken: z.string().nullable(),
  /** When the guest last answered through an invitation link. */
  respondedAt: isoDateTimeSchema.nullable(),
  /** They put themselves on the list, through the shared link. */
  joinedByLink: z.boolean(),
  version: z.number().int(),
});
export type Guest = z.infer<typeof guestSchema>;
export const guestSummarySchema = z.object({
  invited: z.number().int(),
  attending: z.number().int(),
  declined: z.number().int(),
  /** Answered that they are not sure. */
  maybe: z.number().int(),
  /** No answer yet. */
  awaiting: z.number().int(),
  /** Not settled: `maybe` and `awaiting` together. */
  pending: z.number().int(),
  /** Attending guests plus their plus-ones. */
  expectedAttendance: z.number().int(),
  total: z.number().int(),
});
export const guestListSchema = z.object({ guests: z.array(guestSchema), summary: guestSummarySchema, groups: z.array(z.string()) });

export const invitationSchema = z.object({
  id: uuidSchema,
  channel: invitationChannelSchema,
  role: invitableRoleSchema,
  /** The invited email or phone number; null for an open link. */
  target: z.string().nullable(),
  status: z.enum(['PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED']),
  expiresAt: isoDateTimeSchema,
  createdAt: isoDateTimeSchema,
  invitedBy: personSchema.nullable(),
});
/** Returned once, at creation: the link holds the only copy of the secret token. */
export const createdInvitationSchema = invitationSchema.extend({ link: z.string() });
export const invitationPreviewSchema = z.object({
  workspaceName: z.string(),
  eventType: workspaceEventTypeSchema,
  role: invitableRoleSchema,
  invitedBy: z.string(),
  expiresAt: isoDateTimeSchema,
});
export const peopleSchema = z.object({ members: z.array(memberSchema), invitations: z.array(invitationSchema) });

export const attachmentSchema = z.object({ id: uuidSchema, name: z.string(), mimeType: z.string(), sizeBytes: z.number().int(), url: z.string() });
export type Attachment = z.infer<typeof attachmentSchema>;

export const suggestionEventSchema = z.object({
  id: uuidSchema,
  kind: z.enum(['CREATED', 'REVISED', 'COMMENTED', 'APPROVED', 'DECLINED', 'CHANGES_REQUESTED', 'WITHDRAWN', 'APPLY_FAILED']),
  actor: personSchema.nullable(),
  note: z.string().nullable(),
  createdAt: isoDateTimeSchema,
});
export const suggestionCommentSchema = z.object({ id: uuidSchema, author: personSchema.nullable(), body: z.string(), createdAt: isoDateTimeSchema });
export const suggestionSchema = z.object({
  id: uuidSchema,
  kind: suggestionKindSchema,
  title: z.string(),
  description: z.string().nullable(),
  reason: z.string().nullable(),
  proposal: suggestionProposalSchema.nullable(),
  /** What the proposal refers to, resolved by the API (title, photo, link). */
  subject: z
    .object({ title: z.string(), subtitle: z.string().nullable(), image: venueImageSchema.nullable(), href: z.string().nullable(), category: planCategorySchema.nullable() })
    .nullable(),
  /** The exact listed price at the time of suggesting, computed by the API. */
  price: itemPriceSchema.nullable(),
  status: suggestionStatusSchema,
  author: personSchema.nullable(),
  decidedBy: personSchema.nullable(),
  decidedAt: isoDateTimeSchema.nullable(),
  decisionNote: z.string().nullable(),
  /** The plan item, schedule entry, task… the approval created or changed. */
  appliedRef: z.object({ type: z.string(), id: uuidSchema }).nullable(),
  attachments: z.array(attachmentSchema),
  commentCount: z.number().int(),
  version: z.number().int(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type Suggestion = z.infer<typeof suggestionSchema>;
export const suggestionDetailSchema = suggestionSchema.extend({
  comments: z.array(suggestionCommentSchema),
  history: z.array(suggestionEventSchema),
});
export type SuggestionDetail = z.infer<typeof suggestionDetailSchema>;

export const workspaceRecordSchema = z.object({
  id: uuidSchema,
  kind: recordKindSchema,
  title: z.string(),
  note: z.string().nullable(),
  date: localDateSchema.nullable(),
  file: attachmentSchema.nullable(),
  itemId: uuidSchema.nullable(),
  bookingId: uuidSchema.nullable(),
  /** System records (booking confirmations, price changes) cannot be edited or deleted by members. */
  system: z.boolean(),
  createdBy: personSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type WorkspaceRecord = z.infer<typeof workspaceRecordSchema>;

export const activitySchema = z.object({
  id: uuidSchema,
  actor: personSchema.nullable(),
  action: z.string(),
  summary: z.string(),
  createdAt: isoDateTimeSchema,
});
export type WorkspaceActivity = z.infer<typeof activitySchema>;

export const notificationSchema = z.object({
  id: uuidSchema,
  kind: notificationKindSchema,
  title: z.string(),
  body: z.string().nullable(),
  /** Relative web path to open, e.g. /my-events/<id>/people. */
  href: z.string().nullable(),
  workspaceId: uuidSchema.nullable(),
  readAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type Notification = z.infer<typeof notificationSchema>;
export const notificationListSchema = z.object({ notifications: z.array(notificationSchema), unread: z.number().int() });

export const nextStepSchema = z.object({ key: z.string(), title: z.string(), href: z.string() });

/** Everything the dashboard shows, in one request. */
export const workspaceOverviewSchema = z.object({
  workspace: workspaceSchema,
  progress: progressSchema,
  budget: budgetSummarySchema,
  selected: z.array(planItemSchema),
  upcoming: z.array(scheduleEntrySchema),
  dueTasks: z.array(taskSchema),
  /** The checklist in short: titles of what is done and what is left. */
  checklist: z.object({ total: z.number().int(), done: z.array(z.string()), left: z.array(z.string()) }),
  pendingSuggestions: z.array(suggestionSchema),
  nextSteps: z.array(nextStepSchema),
  priceAlerts: z.number().int(),
  recentActivity: z.array(activitySchema),
});
export type WorkspaceOverview = z.infer<typeof workspaceOverviewSchema>;

export const planSchema = z.object({ items: z.array(planItemSchema), budget: budgetSummarySchema });
export type Plan = z.infer<typeof planSchema>;
