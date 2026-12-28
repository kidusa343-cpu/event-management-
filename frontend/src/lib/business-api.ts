/**
 * Browser-side calls of the vendor website. Every response is validated against the shared contract;
 * the API checks membership, role, category rules and availability on each one.
 */
import {
  ROUTES,
  businessBookingSchema,
  businessCalendarSchema,
  businessProfileSchema,
  createdListingSchema,
  listingSchema,
  organizationSchema,
  uploadedPhotoSchema,
  type BookingPeriod,
  type CalendarTarget,
  type CreateListing,
  type ListingOptionInput,
  type SetCalendarDates,
  type UpdateBusinessProfile,
  type UpdateVendorListing,
  type UpdateVenueListing,
} from '@event-platform/shared';
import { z } from 'zod';
import { ApiError, api, apiRequest, userMessageFor } from './api-client';
import type { FieldErrors } from './form';

const B = ROUTES.business;
const none = z.undefined();
export interface PhotoInput {
  url: string;
  alt: string;
}

export const businessApi = {
  createBusiness: (name: string) => apiRequest('POST', ROUTES.organizations.collection, { body: { name, kind: 'VENDOR' }, schema: organizationSchema }),
  updateProfile: (orgId: string, body: UpdateBusinessProfile) => apiRequest('PATCH', B.profile(orgId), { body, schema: businessProfileSchema }),
  uploadPhoto: (orgId: string, file: Blob) => apiRequest('POST', B.photos(orgId), { file, schema: uploadedPhotoSchema }),

  createListing: (orgId: string, body: CreateListing) => apiRequest('POST', B.listings(orgId), { body, schema: createdListingSchema }),
  updateListing: (orgId: string, id: string, body: UpdateVendorListing | UpdateVenueListing) => apiRequest('PATCH', B.listing(orgId, id), { body, schema: listingSchema }),
  setPhotos: (orgId: string, id: string, photos: PhotoInput[]) => apiRequest('PUT', B.listingPhotos(orgId, id), { body: { photos }, schema: listingSchema }),
  publish: (orgId: string, id: string) => apiRequest('POST', B.publish(orgId, id), { body: {}, schema: listingSchema }),
  unpublish: (orgId: string, id: string) => apiRequest('POST', B.unpublish(orgId, id), { body: {}, schema: listingSchema }),
  removeListing: (orgId: string, id: string) => apiRequest('DELETE', B.listing(orgId, id), { schema: none }),
  addOption: (orgId: string, id: string, body: ListingOptionInput) => apiRequest('POST', B.options(orgId, id), { body, schema: listingSchema }),
  updateOption: (orgId: string, id: string, optionId: string, body: ListingOptionInput) => apiRequest('PUT', B.option(orgId, id, optionId), { body, schema: listingSchema }),
  removeOption: (orgId: string, id: string, optionId: string) => apiRequest('DELETE', B.option(orgId, id, optionId), { schema: listingSchema }),

  calendar: (orgId: string, target: CalendarTarget, id: string, month: string) => apiRequest('GET', `${B.calendar(orgId, target, id)}?month=${encodeURIComponent(month)}`, { schema: businessCalendarSchema }),
  setDates: (orgId: string, target: CalendarTarget, id: string, body: SetCalendarDates) => apiRequest('PUT', B.calendarDates(orgId, target, id), { body, schema: none }),
  setOptionPeriods: (orgId: string, optionId: string, periods: BookingPeriod[]) => api.setOptionPeriods(orgId, optionId, periods),
  setVenuePeriods: api.setVenuePeriods,

  accept: api.acceptBookingRequest,
  decline: api.declineBookingRequest,
  cancelBooking: (orgId: string, source: 'VENUE' | 'VENDOR', id: string, reason: string) => apiRequest('POST', B.cancelBooking(orgId, source, id), { body: { reason }, schema: businessBookingSchema }),
};

/** The server words these for the vendor (dates that are booked, what is missing…), so they are shown as they are. */
const SHOWN_AS_IS = new Set(['LISTING_INCOMPLETE', 'CONFLICT', 'FILE_REJECTED', 'INVALID_STATE_TRANSITION']);

export function businessMessageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (SHOWN_AS_IS.has(error.code)) return error.message;
    if (error.code === 'RATE_LIMITED') return 'That was a lot at once. Wait a minute, then try again.';
    if (error.code === 'EMAIL_NOT_VERIFIED') return 'Please confirm your email address first.';
    if (error.code === 'PAYLOAD_TOO_LARGE') return 'That photo is too large. Use one under 5 MB.';
    if (error.code === 'SLOT_UNAVAILABLE') return 'Another booking already covers these hours, so this cannot be confirmed.';
    if (error.code === 'NOT_FOUND') return 'This is no longer here. Reload the page to see the latest version.';
    // One problem that has no field on this form is said in full instead of pointing at nothing.
    if (error.code === 'VALIDATION_ERROR' && error.details?.length === 1) return error.details[0]!.message;
  }
  return userMessageFor(error);
}

/** The session ended (it does after a day without use) while a page was still open. */
export const isSignedOut = (error: unknown): boolean => error instanceof ApiError && error.code === 'UNAUTHENTICATED';

/** The server's field messages by path ("packages.0.priceMinor"), for showing under each field. */
export function fieldErrorsOf(error: unknown): FieldErrors {
  const out: FieldErrors = {};
  if (error instanceof ApiError && error.code === 'VALIDATION_ERROR') for (const d of error.details ?? []) out[d.path] ??= d.message;
  return out;
}

/** The same shape for a schema checked in the browser before sending. */
export function issuesByPath(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) out[issue.path.join('.')] ??= issue.message;
  return out;
}
