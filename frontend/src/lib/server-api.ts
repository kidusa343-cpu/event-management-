/**
 * Server-side API access for Server Components. Calls the Express API directly over the
 * internal URL, forwarding only the session cookie and the visitor's address, and validates every
 * response against the shared contracts. Never import this from a Client Component.
 */
import { cache } from 'react';
import { cookies, headers as requestHeaders } from 'next/headers';
import {
  COOKIES,
  ROUTES,
  apiPath,
  bookingRequestSchema,
  bookingSchema,
  vendorBookingSchema,
  dataEnvelope,
  destinationSchema,
  errorResponseSchema,
  eventWorkspaceSchema,
  flightOffersSchema,
  flightServiceSchema,
  organizationSchema,
  pageEnvelope,
  publicUserSchema,
  selectionSchema,
  vendorCategoryOverviewSchema,
  vendorDetailSchema,
  vendorSummarySchema,
  venueDetailSchema,
  activitySchema,
  guestInvitationSchema,
  publicInvitationSchema,
  guestListSchema,
  ideaSchema,
  collectionSchema,
  invitationPreviewSchema,
  myInvitationSchema,
  notificationListSchema,
  notificationPreferencesSchema,
  peopleSchema,
  planSchema,
  scheduleEntrySchema,
  suggestionDetailSchema,
  suggestionSchema,
  taskSchema,
  workspaceCardSchema,
  workspaceOverviewSchema,
  workspaceRecordSchema,
  workspaceSchema,
  venueSummarySchema,
  type ErrorIssue,
  type FlightOffers,
  type FlightSearch,
  type PublicUser,
  type VendorCategory,
  type VendorSort,
} from '@event-platform/shared';
import { z } from 'zod';
import { withDestination, type DestinationValue } from './destination';
import { visitorHeaders } from './visitor';

const API = (process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000').replace(/\/$/, '');

export class ServerApiError extends Error {
  override readonly name = 'ServerApiError';
  constructor(readonly status: number, readonly reason?: { message: string; details?: readonly ErrorIssue[] | undefined }) {
    super(`API request failed with status ${status}`);
  }
}

export async function get<T extends z.ZodType>(path: string, schema: T, { auth = true } = {}): Promise<z.output<T>> {
  const headers: Record<string, string> = { Accept: 'application/json', ...visitorHeaders((await requestHeaders()).get('x-forwarded-for')) };
  if (auth) {
    const sid = (await cookies()).get(COOKIES.session)?.value;
    if (sid) headers['Cookie'] = `${COOKIES.session}=${encodeURIComponent(sid)}`;
  }
  const response = await fetch(`${API}${apiPath(path)}`, { headers, cache: 'no-store' });
  if (!response.ok) throw new ServerApiError(response.status, errorResponseSchema.safeParse(await response.json().catch(() => null)).data?.error);
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) throw new ServerApiError(502);
  return parsed.data;
}

export const data = <T extends z.ZodType>(schema: T) => dataEnvelope(schema).transform((e) => (e as { data: z.output<T> }).data);

/**
 * Current user, or null when signed out (401). Asked once per page, however many parts of it want to know,
 * and not at all for visitors without a session.
 */
export const getCurrentUser = cache(async (): Promise<PublicUser | null> => {
  if (!(await cookies()).get(COOKIES.session)?.value) return null;
  try {
    return await get(ROUTES.auth.me, data(publicUserSchema));
  } catch (error) {
    if (error instanceof ServerApiError && error.status === 401) return null;
    throw error;
  }
});

export type VenueQuery = Partial<Record<'country' | 'city' | 'location' | 'date' | 'eventType' | 'guests' | 'category' | 'featured' | 'cursor' | 'limit', string>>;

export async function searchVenues(query: VenueQuery) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v) params.set(k, v);
  const qs = params.toString();
  return get(`${ROUTES.venues.collection}${qs ? `?${qs}` : ''}`, pageEnvelope(venueSummarySchema), { auth: false });
}

/** Venue by slug, or null when it does not exist / is not published. Loaded once per page (title and content both need it). */
export const getVenue = cache(async (slug: string) => {
  try {
    return await get(ROUTES.venues.bySlug(slug), data(venueDetailSchema), { auth: false });
  } catch (error) {
    if (error instanceof ServerApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
});

export interface VendorQuery {
  category?: VendorCategory;
  country?: string | undefined;
  city?: string | undefined;
  location?: string | undefined;
  date?: string | undefined;
  guests?: string | undefined;
  tags?: readonly string[] | undefined;
  sort?: VendorSort | undefined;
  featured?: 'true';
  cursor?: string;
  limit?: string;
}

export async function searchVendors(query: VendorQuery) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    const value = Array.isArray(v) ? v.join(',') : (v as string | undefined);
    if (value) params.set(k, value);
  }
  const qs = params.toString();
  return get(`${ROUTES.vendors.collection}${qs ? `?${qs}` : ''}`, pageEnvelope(vendorSummarySchema), { auth: false });
}

/** Vendor by slug, or null when it does not exist / is not published. Loaded once per page (title and content both need it). */
export const getVendor = cache(async (slug: string) => {
  try {
    return await get(ROUTES.vendors.bySlug(slug), data(vendorDetailSchema), { auth: false });
  } catch (error) {
    if (error instanceof ServerApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
});

/** Published vendors per category, optionally of one destination. */
export const getVendorCategories = (destination: DestinationValue = {}) =>
  get(withDestination(ROUTES.vendors.categories, destination), data(z.array(vendorCategoryOverviewSchema)), { auth: false });

/** Countries and cities with something published, for the destination filter. */
export const getDestinations = () => get(ROUTES.destinations, data(z.array(destinationSchema)), { auth: false });

export const getSelections = () => get(ROUTES.selections.collection, data(z.array(selectionSchema)));
export const getBookingRequests = () => get(ROUTES.bookingRequests.collection, data(z.array(bookingRequestSchema)));
/** Two parts of My Planning show these, so they are loaded once per page. */
export const getBookings = cache(() => get(ROUTES.bookings.collection, data(z.array(bookingSchema))));
export const getVendorBookings = cache(() => get(ROUTES.instantBookings.vendorMine, data(z.array(vendorBookingSchema))));
export const getEvents = () => get(ROUTES.events.collection, data(z.array(eventWorkspaceSchema)));
export const getOrganizations = async () => (await get(`${ROUTES.organizations.collection}?limit=100`, pageEnvelope(organizationSchema))).data;

export async function getEvent(id: string) {
  try {
    return await get(ROUTES.events.item(id), data(eventWorkspaceSchema));
  } catch (error) {
    if (error instanceof ServerApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
}

// ── Flights ────────────────────────────────────────────────────────────────────────────────

/** Whether flights can be searched here; null when that could not be found out, which nobody needs an error page for. */
export const getFlightService = () =>
  get(ROUTES.flights.service, data(flightServiceSchema)).catch((error: unknown) => {
    if (error instanceof ServerApiError) return null;
    throw error;
  });

/** What was found, or what is wrong: with one of the search's fields (`path`), or with the airline's service. */
export type FlightResult = { found: FlightOffers } | { problem: { path: string | null; message: string } };

export async function searchFlights(search: FlightSearch): Promise<FlightResult> {
  const query = new URLSearchParams(Object.entries(search).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])));
  try {
    return { found: await get(`${ROUTES.flights.offers}?${query.toString()}`, data(flightOffersSchema)) };
  } catch (error) {
    if (!(error instanceof ServerApiError) || !error.reason || ![400, 503].includes(error.status)) throw error;
    const issue = error.reason.details?.[0];
    return { problem: { path: issue?.path ?? null, message: issue?.message ?? error.reason.message } };
  }
}

// ── My Event Workspace ─────────────────────────────────────────────────────────────────────

const W = ROUTES.workspaces;

/** null when the workspace does not exist or the person is not a member (the API answers 404). */
async function orNull<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof ServerApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
}

export const getWorkspaces = (status: 'ACTIVE' | 'ARCHIVED' = 'ACTIVE') => get(`${W.collection}?status=${status}`, data(z.array(workspaceCardSchema)));
/** Asked once per page: the page's title, its frame and its section all want to know. */
export const getWorkspace = cache((id: string) => orNull(() => get(W.item(id), data(workspaceSchema))));
export const getWorkspaceOverview = (id: string) => get(W.overview(id), data(workspaceOverviewSchema));
export const getPlan = (id: string) => get(W.items(id), data(planSchema));
export const getSchedule = (id: string) => get(W.schedule(id), data(z.array(scheduleEntrySchema)));
export const getTasks = (id: string) => get(W.tasks(id), data(z.array(taskSchema)));
export const getTaskSuggestions = (id: string) =>
  get(W.taskSuggestions(id), data(z.array(z.object({ key: z.string(), title: z.string(), daysBefore: z.number(), category: z.string().optional(), dueDate: z.string().nullable() }))));
export const getIdeas = (id: string) => get(W.ideas(id), data(z.object({ ideas: z.array(ideaSchema), collections: z.array(collectionSchema) })));
export const getGuests = (id: string) => get(W.guests(id), data(guestListSchema));
export const getGuestInvitation = (id: string) => get(W.guestInvitation(id), data(guestInvitationSchema));
export const getPeople = (id: string) => get(W.people(id), data(peopleSchema));
export const getSuggestions = (id: string) => get(W.suggestions(id), data(z.array(suggestionSchema)));
export const getSuggestion = (id: string, sid: string) => orNull(() => get(W.suggestion(id, sid), data(suggestionDetailSchema)));
export const getRecords = (id: string) => get(W.records(id), data(z.array(workspaceRecordSchema)));
export const getActivity = (id: string) => get(W.activity(id), data(z.array(activitySchema)));
export const getWorkspaceBookings = (id: string) =>
  get(
    W.bookings(id),
    data(z.array(z.object({ id: z.string(), venueId: z.string(), venueName: z.string(), startsAt: z.string(), endsAt: z.string(), totalMinor: z.number(), currency: z.string() }))),
  );
export const getMyInvitations = () => get(ROUTES.invitations.mine, data(z.array(myInvitationSchema)));
export const getNotifications = () => get(ROUTES.notifications.collection, data(notificationListSchema));
export const getNotificationPreferences = () => get(ROUTES.notifications.preferences, data(notificationPreferencesSchema));
/** An invitation as its guest sees it. Asked once per page, for the page and its title. */
export const getPublicInvitation = cache((token: string) => orNull(() => get(ROUTES.rsvp.invitation(token), data(publicInvitationSchema), { auth: false })));
export const getInvitationPreview = (token: string) => orNull(() => get(ROUTES.invitations.preview(token), data(invitationPreviewSchema), { auth: false }));
