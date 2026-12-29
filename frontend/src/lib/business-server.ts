/**
 * Server-side loading for the vendor website (/vendor/…). Never import this from a Client Component.
 *
 * Which business is open comes from a cookie, but only among the businesses the signed-in person
 * belongs to; the API checks the membership again on every request.
 */
import { cache } from 'react';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import {
  COOKIES,
  ROUTES,
  businessBookingListSchema,
  businessBookingSchema,
  businessCalendarSchema,
  businessDashboardSchema,
  businessProfileSchema,
  hasPermission,
  listingCardSchema,
  listingSchema,
  type BookingBucket,
  type BookingSource,
  type CalendarTarget,
  type organizationSchema,
  type PublicUser,
} from '@event-platform/shared';
import { z } from 'zod';
import { BUSINESS_COOKIE } from './business';
import { ServerApiError, data, get, getCurrentUser, getOrganizations } from './server-api';

export type Business = z.infer<typeof organizationSchema>;

export interface BusinessContext {
  user: PublicUser;
  /** The business being managed, or null when the person has none yet. */
  business: Business | null;
  businesses: Business[];
  /** What the person's role allows. The API enforces the same rules. */
  can: { edit: boolean; respond: boolean; editProfile: boolean };
}

/** A session that has ended: `getCurrentUser` says so. Every other failure stays one. */
function noneWhenSignedOut(error: unknown): Business[] {
  if (error instanceof ServerApiError && error.status === 401) return [];
  throw error;
}

/** The signed-in person and the business they are managing; null when signed out. */
export const loadBusiness = cache(async (): Promise<BusinessContext | null> => {
  const jar = await cookies();
  if (!jar.get(COOKIES.session)?.value) return null;
  // Asked together: every page of the vendor website waits for both.
  const [user, all] = await Promise.all([getCurrentUser(), getOrganizations().catch(noneWhenSignedOut)]);
  if (!user) return null;
  const businesses = all.filter((o) => (o.kind === 'VENDOR' || o.kind === 'VENUE_OPERATOR') && hasPermission(o.myRole, 'venues:read'));
  const wanted = jar.get(BUSINESS_COOKIE)?.value;
  const business = businesses.find((b) => b.id === wanted) ?? businesses[0] ?? null;
  const allows = (p: Parameters<typeof hasPermission>[1]) => business !== null && hasPermission(business.myRole, p);
  return { user, business, businesses, can: { edit: allows('venues:write'), respond: allows('bookings:respond'), editProfile: allows('org:update') } };
});

/**
 * The business for a private vendor page. Signed-out visitors go to the vendor sign-in page and come
 * back afterwards; a person without a business is asked to set one up first.
 */
export async function requireBusiness(next: string): Promise<BusinessContext & { business: Business }> {
  const context = await loadBusiness();
  if (!context) redirect(`/vendor/login?next=${encodeURIComponent(next)}`);
  if (!context.business) redirect('/vendor/setup');
  return { ...context, business: context.business };
}

/** Anything that is not this business's own (the API answers 404) is simply "not found". */
async function own<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof ServerApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
}

const B = ROUTES.business;

export const getDashboard = (orgId: string) => get(B.dashboard(orgId), data(businessDashboardSchema));
export const getBusinessProfile = (orgId: string) => get(B.profile(orgId), data(businessProfileSchema));
export const getListings = (orgId: string) => get(B.listings(orgId), data(z.array(listingCardSchema)));
export const getListing = (orgId: string, id: string) => own(() => get(B.listing(orgId, id), data(listingSchema)));
export const getCalendar = (orgId: string, target: CalendarTarget, id: string, month?: string) =>
  own(() => get(`${B.calendar(orgId, target, id)}${month ? `?month=${encodeURIComponent(month)}` : ''}`, data(businessCalendarSchema)));
export const getBusinessBookings = (orgId: string, bucket: BookingBucket) => get(`${B.bookings(orgId)}?bucket=${bucket}`, data(businessBookingListSchema));
export const getBusinessBooking = (orgId: string, source: BookingSource, id: string) => own(() => get(B.booking(orgId, source, id), data(businessBookingSchema)));
