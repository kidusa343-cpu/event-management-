import {
  COOKIES,
  HEADERS,
  ROUTES,
  SAFE_HTTP_METHODS,
  acceptedResponseSchema,
  apiPath,
  bookingRequestSchema,
  dayAvailabilitySchema,
  quoteResponseSchema,
  selectionSchema,
  dataEnvelope,
  errorResponseSchema,
  loginResponseSchema,
  publicUserSchema,
  readinessSchema,
  optionAvailabilitySchema,
  supplierAvailabilitySchema,
  vendorBookingSchema,
  venueBookingResultSchema,
  venueCalendarSchema,
  venuePeriodsSchema,
  cancelBookingResultSchema,
  type BookingPeriod,
  type CreateVendorBooking,
  type CreateVenueBooking,
  type ErrorCode,
  type CreateBookingRequest,
  type ErrorIssue,
  type LoginRequest,
  type QuoteRequest,
  type RegisterRequest,
  type SelectionList,
} from '@event-platform/shared';
import { z } from 'zod';

export type ClientErrorCode = ErrorCode | 'NETWORK_ERROR' | 'INVALID_RESPONSE';

export class ApiError extends Error {
  override readonly name = 'ApiError';
  constructor(
    readonly status: number,
    readonly code: ClientErrorCode,
    message: string,
    readonly requestId?: string,
    readonly details?: readonly ErrorIssue[],
  ) {
    super(message);
  }
}

export function readCookie(name: string, cookieString: string = globalThis.document?.cookie ?? ''): string | undefined {
  for (const part of cookieString.split(';')) {
    const [rawKey, ...rest] = part.trim().split('=');
    if (rawKey === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

interface RequestOptions<S extends z.ZodType> {
  body?: unknown;
  schema: S;
  /** Non-2xx statuses whose body is still a valid data envelope (e.g. 503 readiness). */
  acceptStatuses?: readonly number[];
  /** Extra request headers (e.g. Idempotency-Key). */
  headers?: Record<string, string>;
}

/**
 * Contract-validated request helper. Every response body is parsed with the shared
 * schema, so contract drift surfaces as INVALID_RESPONSE instead of undefined behaviour.
 */
export async function apiRequest<S extends z.ZodType>(
  method: string,
  path: string,
  options: RequestOptions<S>,
): Promise<z.output<S>> {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (!SAFE_HTTP_METHODS.has(method)) {
    const csrf = readCookie(COOKIES.csrf);
    if (csrf) headers[HEADERS.csrf] = csrf;
  }

  let response: Response;
  try {
    response = await fetch(apiPath(path), {
      method,
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Unable to reach the server. Check your connection.');
  }

  const json: unknown = response.status === 204 ? { data: undefined } : await response.json().catch(() => null);

  if (!response.ok && !options.acceptStatuses?.includes(response.status)) {
    const parsed = errorResponseSchema.safeParse(json);
    if (parsed.success) {
      const { code, message, requestId, details } = parsed.data.error;
      throw new ApiError(response.status, code, message, requestId, details);
    }
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'Unexpected response from server');
  }

  const parsed = dataEnvelope(options.schema).safeParse(json);
  if (!parsed.success) {
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'Unexpected response from server');
  }
  return (parsed.data as { data: z.output<S> }).data;
}

const messageSchema = acceptedResponseSchema;

export const api = {
  readiness: () =>
    apiRequest('GET', ROUTES.health.ready, { schema: readinessSchema, acceptStatuses: [503] }),
  register: (body: RegisterRequest) => apiRequest('POST', ROUTES.auth.register, { body, schema: messageSchema }),
  login: (body: LoginRequest) => apiRequest('POST', ROUTES.auth.login, { body, schema: loginResponseSchema }),
  logout: () => apiRequest('POST', ROUTES.auth.logout, { schema: z.undefined() }),
  me: () => apiRequest('GET', ROUTES.auth.me, { schema: publicUserSchema }),
  verifyEmail: (token: string) =>
    apiRequest('POST', ROUTES.auth.verifyEmail, { body: { token }, schema: messageSchema }),
  resendVerification: () => apiRequest('POST', ROUTES.auth.resendVerification, { schema: messageSchema }),
  forgotPassword: (email: string) => apiRequest('POST', ROUTES.auth.forgotPassword, { body: { email }, schema: messageSchema }),
  resetPassword: (token: string, password: string) =>
    apiRequest('POST', ROUTES.auth.resetPassword, { body: { token, password }, schema: messageSchema }),

  dayAvailability: (venueId: string, date: string) =>
    apiRequest('GET', `${ROUTES.venues.availability(venueId)}?date=${encodeURIComponent(date)}`, { schema: dayAvailabilitySchema }),
  quote: (venueId: string, body: QuoteRequest) => apiRequest('POST', ROUTES.venues.quote(venueId), { body, schema: quoteResponseSchema }),

  saveSelection: (venueId: string, list: SelectionList) =>
    apiRequest('PUT', ROUTES.selections.item(venueId), { body: { list }, schema: selectionSchema }),
  removeSelection: (venueId: string) => apiRequest('DELETE', ROUTES.selections.item(venueId), { schema: z.undefined() }),

  /** The Idempotency-Key makes retries of the same submission safe (no duplicate requests). */
  createBookingRequest: (body: CreateBookingRequest, idempotencyKey: string) =>
    apiRequest('POST', ROUTES.bookingRequests.collection, {
      body,
      schema: bookingRequestSchema,
      headers: { [HEADERS.idempotencyKey]: idempotencyKey },
    }),
  /** Periods a venue has free on a date, each with the venue's own price. */
  venuePeriods: (venueId: string, date: string, guests?: number) =>
    apiRequest('GET', `${ROUTES.venues.periods(venueId)}?date=${encodeURIComponent(date)}${guests ? `&guests=${guests}` : ''}`, { schema: venuePeriodsSchema }),
  /** Books a venue period at once (no request waits for the venue). */
  bookVenue: (body: CreateVenueBooking, idempotencyKey: string) =>
    apiRequest('POST', ROUTES.instantBookings.venue, { body, schema: venueBookingResultSchema, headers: { [HEADERS.idempotencyKey]: idempotencyKey } }),
  /** Which dates (and periods) a venue can still be booked, from a date (default today) for about two months. */
  venueCalendar: (venueId: string, from?: string) =>
    apiRequest('GET', `${ROUTES.venues.calendar(venueId)}${from ? `?from=${encodeURIComponent(from)}` : ''}`, { schema: venueCalendarSchema }),
  /** Cancels one of the customer's own upcoming bookings; its date and period are free again at once. */
  cancelBooking: (kind: 'VENUE' | 'VENDOR', bookingId: string) =>
    apiRequest('POST', kind === 'VENUE' ? ROUTES.instantBookings.cancelVenue(bookingId) : ROUTES.instantBookings.cancelVendor(bookingId), { body: {}, schema: cancelBookingResultSchema }),
  optionAvailability: (vendorSlug: string, optionSlug: string, from?: string) =>
    apiRequest('GET', `${ROUTES.vendors.optionAvailability(vendorSlug, optionSlug)}${from ? `?from=${encodeURIComponent(from)}` : ''}`, { schema: optionAvailabilitySchema }),
  bookVendor: (body: CreateVendorBooking, idempotencyKey: string) =>
    apiRequest('POST', ROUTES.instantBookings.vendor, { body, schema: vendorBookingSchema, headers: { [HEADERS.idempotencyKey]: idempotencyKey } }),

  supplierAvailability: (orgId: string) => apiRequest('GET', ROUTES.supplier.availability(orgId), { schema: z.array(supplierAvailabilitySchema) }),
  setVenuePeriods: (orgId: string, venueId: string, windows: Record<'MORNING' | 'LUNCH' | 'DINNER' | 'FULL_DAY', [number, number] | null>) =>
    apiRequest('PUT', ROUTES.supplier.venuePeriods(orgId, venueId), { body: windows, schema: z.undefined() }),
  blockVenueDate: (orgId: string, venueId: string, date: string, reason?: string) =>
    apiRequest('POST', ROUTES.supplier.venueBlocked(orgId, venueId), { body: reason ? { date, reason } : { date }, schema: z.undefined() }),
  unblockVenueDate: (orgId: string, venueId: string, date: string) =>
    apiRequest('DELETE', ROUTES.supplier.venueBlockedDate(orgId, venueId, date), { schema: z.undefined() }),
  setOptionPeriods: (orgId: string, optionId: string, periods: BookingPeriod[]) =>
    apiRequest('PUT', ROUTES.supplier.optionPeriods(orgId, optionId), { body: { periods }, schema: z.undefined() }),
  blockOptionDate: (orgId: string, optionId: string, date: string, reason?: string) =>
    apiRequest('POST', ROUTES.supplier.optionBlocked(orgId, optionId), { body: reason ? { date, reason } : { date }, schema: z.undefined() }),
  unblockOptionDate: (orgId: string, optionId: string, date: string) =>
    apiRequest('DELETE', ROUTES.supplier.optionBlockedDate(orgId, optionId, date), { schema: z.undefined() }),

  withdrawBookingRequest: (id: string) => apiRequest('POST', ROUTES.bookingRequests.withdraw(id), { schema: bookingRequestSchema }),
  acceptBookingRequest: (orgId: string, id: string) =>
    apiRequest('POST', ROUTES.manage.accept(orgId, id), { schema: bookingRequestSchema }),
  declineBookingRequest: (orgId: string, id: string, reason?: string) =>
    apiRequest('POST', ROUTES.manage.decline(orgId, id), { body: reason ? { reason } : {}, schema: bookingRequestSchema }),
};

/** URL-safe random key for idempotent submissions. */
export function newIdempotencyKey(): string {
  return crypto.randomUUID().replaceAll('-', '') + Date.now().toString(36);
}

/** Maps API errors to user-facing copy. Never shows raw server messages for unexpected failures. */
export function userMessageFor(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.';
  switch (error.code) {
    case 'INVALID_CREDENTIALS':
      return 'Email or password is incorrect.';
    case 'RATE_LIMITED':
      return 'Too many attempts. Please wait a minute and try again.';
    case 'VALIDATION_ERROR':
      return 'Please check the highlighted fields.';
    case 'INVALID_OR_EXPIRED_TOKEN':
      return 'This link is invalid or has expired.';
    case 'NETWORK_ERROR':
      return error.message;
    case 'UNAUTHENTICATED':
      return 'Please sign in to continue.';
    case 'EMAIL_NOT_VERIFIED':
      return 'Please verify your email address before booking.';
    case 'SLOT_UNAVAILABLE':
      return 'Someone has just booked that. Please choose another date or period.';
    case 'NOT_AVAILABLE':
      return error.message; // the server's own wording, e.g. "Ride Co is not available on 2027-02-10."
    case 'VENUE_UNAVAILABLE':
      return 'The venue is not available for that date and time.';
    case 'PRICE_CHANGED':
      return 'The price has changed since you checked. Please review the updated quote.';
    case 'IDEMPOTENCY_KEY_REUSED':
      return 'This request was already submitted with different details. Please try again.';
    case 'INVALID_STATE_TRANSITION':
      return 'This request can no longer be changed.';
    case 'FORBIDDEN':
      return 'You do not have permission to do that.';
    case 'NOT_FOUND':
      return 'We could not find that.';
    default:
      return 'Something went wrong. Please try again.';
  }
}
