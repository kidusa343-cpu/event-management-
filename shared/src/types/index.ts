import type { z } from 'zod';
import type {
  acceptedResponseSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  loginResponseSchema,
  publicUserSchema,
  registerRequestSchema,
  resetPasswordRequestSchema,
  verifyEmailRequestSchema,
} from '../schemas/auth.js';
import type { auditLogSchema } from '../schemas/audit.js';
import type { livenessSchema, readinessSchema } from '../schemas/health.js';
import type {
  createOrganizationRequestSchema,
  organizationKindSchema,
  organizationMemberSchema,
  organizationSchema,
} from '../schemas/organization.js';

export type RegisterRequest = z.infer<typeof registerRequestSchema>;
export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type LoginResponse = z.infer<typeof loginResponseSchema>;
export type VerifyEmailRequest = z.infer<typeof verifyEmailRequestSchema>;
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;
export type PublicUser = z.infer<typeof publicUserSchema>;
export type AcceptedResponse = z.infer<typeof acceptedResponseSchema>;
export type Liveness = z.infer<typeof livenessSchema>;
export type Readiness = z.infer<typeof readinessSchema>;
export type OrganizationKind = z.infer<typeof organizationKindSchema>;
export type CreateOrganizationRequest = z.infer<typeof createOrganizationRequestSchema>;
export type Organization = z.infer<typeof organizationSchema>;
export type OrganizationMember = z.infer<typeof organizationMemberSchema>;
export type AuditLog = z.infer<typeof auditLogSchema>;

import type * as venue from '../schemas/venue.js';
import type * as booking from '../schemas/booking.js';
export type VenueCategory = z.infer<typeof venue.venueCategorySchema>;
export type EventType = z.infer<typeof venue.eventTypeSchema>;
export type VenueSearchQuery = z.input<typeof venue.venueSearchQuerySchema>;
export type VenueSummary = z.infer<typeof venue.venueSummarySchema>;
export type VenueDetail = z.infer<typeof venue.venueDetailSchema>;
export type VenueSpace = z.infer<typeof venue.venueSpaceSchema>;
export type VenueReview = z.infer<typeof venue.reviewSchema>;
export type DayAvailability = z.infer<typeof venue.dayAvailabilitySchema>;
export type QuoteRequest = z.infer<typeof venue.quoteRequestSchema>;
export type QuoteResponse = z.infer<typeof venue.quoteResponseSchema>;
export type QuoteDto = z.infer<typeof venue.quoteSchema>;
export type SelectionList = z.infer<typeof booking.selectionListSchema>;
export type Selection = z.infer<typeof booking.selectionSchema>;
export type VenueRef = z.infer<typeof booking.venueRefSchema>;
export type CreateBookingRequest = z.infer<typeof booking.createBookingRequestSchema>;
export type BookingRequestDto = z.infer<typeof booking.bookingRequestSchema>;
export type BookingRequestStatus = z.infer<typeof booking.bookingRequestStatusSchema>;
export type BookingDto = z.infer<typeof booking.bookingSchema>;
export type EventWorkspace = z.infer<typeof booking.eventWorkspaceSchema>;

import type * as vendor from '../schemas/vendor.js';
export type VendorVerification = z.infer<typeof vendor.vendorVerificationSchema>;
export type ServicePricingModel = z.infer<typeof vendor.servicePricingModelSchema>;
export type VendorSort = z.infer<typeof vendor.vendorSearchQuerySchema>['sort'];
export type VendorSearchQuery = z.input<typeof vendor.vendorSearchQuerySchema>;
export type VendorPrice = z.infer<typeof vendor.vendorPriceSchema>;
export type VendorSummary = z.infer<typeof vendor.vendorSummarySchema>;
export type VendorDetail = z.infer<typeof vendor.vendorDetailSchema>;
export type VendorService = z.infer<typeof vendor.vendorServiceSchema>;
export type VendorPackage = z.infer<typeof vendor.vendorPackageSchema>;
export type VendorExtra = z.infer<typeof vendor.vendorExtraSchema>;
export type VendorReview = z.infer<typeof vendor.vendorReviewSchema>;
export type VendorCategoryOverview = z.infer<typeof vendor.vendorCategoryOverviewSchema>;
