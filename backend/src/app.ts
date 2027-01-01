import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';
import { API_PREFIX, LISTING_PHOTO_MIME_TYPES, idParamsSchema } from '@event-platform/shared';
import type { AppConfig } from './config/env.js';
import { systemClock, type Clock } from './lib/clock.js';
import { parseInput, sendData } from './lib/http.js';
import type { Logger } from './lib/logger.js';
import type { PrismaClient } from './lib/prisma.js';
import { authenticate } from './middleware/authenticate.js';
import { clientAddress } from './middleware/client-address.js';
import { requireOrgPermission, requireVerifiedEmail } from './middleware/authorize.js';
import { requireJsonContentType } from './middleware/content-type.js';
import { csrfProtection } from './middleware/csrf.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { createRateLimiter } from './middleware/rate-limit.js';
import { requestId } from './middleware/request-id.js';
import { corsPolicy, securityHeaders } from './middleware/security.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { AuthService } from './modules/auth/auth.service.js';
import type { Mailer } from './modules/auth/mailer.js';
import { SessionService } from './modules/auth/session.service.js';
import { healthRouter } from './modules/health/health.routes.js';
import { organizationRouter } from './modules/organizations/organization.routes.js';
import { BookingService } from './modules/bookings/booking.service.js';
import { bookingRequestRouter, bookingRouter, eventRouter, manageBookingRouter } from './modules/bookings/booking.routes.js';
import { SupplierService } from './modules/suppliers/supplier.service.js';
import { supplierRouter } from './modules/suppliers/supplier.routes.js';
import { InstantBookingService } from './modules/bookings/instant-booking.service.js';
import { instantBookingRouter, optionAvailabilityRouter, venuePeriodRouter } from './modules/bookings/instant-booking.routes.js';
import { FlightBookingService } from './modules/flights/flight-booking.service.js';
import { FlightDesk } from './modules/flights/flight-offers.js';
import { flightBookingRouter, flightRouter } from './modules/flights/flight.routes.js';
import type { FlightProvider } from './modules/flights/provider.js';
import { SampleFlightProvider } from './modules/flights/sample-provider.js';
import { selectionRouter } from './modules/selections/selection.routes.js';
import { destinationRouter } from './modules/destinations/destination.routes.js';
import { VenueService } from './modules/venues/venue.service.js';
import { venueRouter } from './modules/venues/venue.routes.js';
import { VendorDiscoveryService } from './modules/vendors/vendor.service.js';
import { vendorRouter } from './modules/vendors/vendor.routes.js';
import { OrganizationService } from './modules/organizations/organization.service.js';
import { businessActor } from './modules/business/actor.js';
import { BookingDeskService } from './modules/business/booking-desk.service.js';
import { businessRouter, type BusinessServices } from './modules/business/business.routes.js';
import { CalendarService } from './modules/business/calendar.service.js';
import { DashboardService } from './modules/business/dashboard.service.js';
import { ListingService } from './modules/business/listing.service.js';
import { PhotoService } from './modules/business/photo.service.js';
import { ProfileService } from './modules/business/profile.service.js';
import { requireWorkspace } from './modules/workspaces/access.js';
import { GuestInvitationService } from './modules/workspaces/guest-invitation.service.js';
import { NotificationService } from './modules/workspaces/notification.service.js';
import { OrganizeService } from './modules/workspaces/organize.service.js';
import { PeopleService } from './modules/workspaces/people.service.js';
import { PlanService } from './modules/workspaces/plan.service.js';
import { RsvpService } from './modules/workspaces/rsvp.service.js';
import { rsvpRouter } from './modules/workspaces/rsvp.routes.js';
import { SuggestionService } from './modules/workspaces/suggestion.service.js';
import { WorkspaceService } from './modules/workspaces/workspace.service.js';
import { invitationRouter, meRouter, workspaceRouter, type WorkspaceServices } from './modules/workspaces/workspace.routes.js';

export interface AppDeps {
  config: AppConfig;
  prisma: PrismaClient;
  logger: Logger;
  mailer: Mailer;
  clock?: Clock;
  /** Used instead of the configured flight provider. */
  flights?: FlightProvider;
}

/** At most this many answers to invitations per visitor and window: plenty for a family on one phone. */
const MAX_ANSWERS = 60;

/** The address as it may be logged: without the query, and without the key of an invitation link, which is a way in. */
const loggedPath = (url: string) => url.split('?')[0]!.replace(new RegExp(`^(${API_PREFIX}/(?:rsvp|invitations)/)(?!accept$)[^/]+`), '$1[key]');

/** Pure composition root: builds the Express app without binding a port (testable). */
export function createApp({ config, prisma, logger, mailer, clock = systemClock, flights }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.set('query parser', 'simple');

  const sessions = new SessionService(prisma, config, clock);
  const auth = new AuthService(prisma, sessions, mailer, logger, config, clock);
  const orgs = new OrganizationService(prisma);
  const venues = new VenueService(prisma, clock);
  const vendors = new VendorDiscoveryService(prisma, clock);
  const bookings = new BookingService(prisma, clock);
  const flightDesk = new FlightDesk(flights ?? (config.flights.provider === 'mock' ? new SampleFlightProvider(clock) : null), config.flights.discountPercent, clock, logger);
  const plan = new PlanService(prisma, clock, flightDesk);
  const flightBookings = new FlightBookingService(prisma, clock, flightDesk, plan, logger);
  const instant = new InstantBookingService(prisma, clock, plan);
  const suppliers = new SupplierService(prisma, clock);
  const organize = new OrganizeService(prisma, clock);
  const photos = new PhotoService(prisma, clock);
  const desk = new BookingDeskService(prisma, clock, plan);
  const business: BusinessServices = {
    listings: new ListingService(prisma, clock, photos),
    calendar: new CalendarService(prisma, clock),
    desk,
    dashboard: new DashboardService(prisma, clock, desk),
    profile: new ProfileService(prisma, photos),
  };
  const workspaceServices: WorkspaceServices = {
    workspaces: new WorkspaceService(prisma, plan, clock),
    plan,
    organize,
    guestInvitation: new GuestInvitationService(prisma),
    people: new PeopleService(prisma, clock, config),
    suggestions: new SuggestionService(prisma, plan, organize, clock),
    notifications: new NotificationService(prisma, clock),
  };

  app.use(requestId);
  app.use(securityHeaders(config));
  app.use(corsPolicy(config));

  // Probes are served before request logging: they are excluded from access logs anyway, and the
  // per-request child logger was measurable overhead under PERF-01 load. Request IDs, security
  // headers and CORS still apply.
  const health = healthRouter({ pingDatabase: () => prisma.$queryRaw`SELECT 1`, logger });
  app.use('/health', health);

  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).requestId,
      autoLogging: { ignore: (req) => (req.url ?? '').includes('/health/') }, // versioned /api/v1/health/*
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          path: loggedPath(req.url),
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  const api = express.Router();
  api.use('/health', health);
  // Who is asking decides how much they may ask for (security.md §4). Everyone reaches the API through the
  // web server, so without this the whole platform would share one address and one allowance.
  const { windowMs, max, addressMax, authMax, uploadMax } = config.rateLimit;
  api.use(clientAddress(config, logger));
  // A ceiling per address, checked before anything touches the database: made-up sessions cost nothing.
  api.use(createRateLimiter({ windowMs, limit: addressMax, by: 'address', headers: false }));
  // Listing photos are public, immutable and fetched by the web server's image optimiser, which caches
  // them. They get a limit of their own (same size) so a page full of photos never uses up the API's.
  api.get('/photos/:id', createRateLimiter({ windowMs, limit: max, sharedLimit: addressMax, by: 'address' }), async (req, res) => {
    const { id } = parseInput(idParamsSchema, req.params);
    const photo = await photos.read(id);
    res.setHeader('Content-Type', photo.mimeType);
    res.setHeader('Content-Length', String(photo.sizeBytes));
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('ETag', `"${photo.sha256}"`);
    res.setHeader('Content-Disposition', 'inline');
    res.end(Buffer.from(photo.data));
  });
  api.use(cookieParser());
  api.use(authenticate(sessions));
  api.use(createRateLimiter({ windowMs, limit: max, sharedLimit: addressMax, by: 'visitor' }));
  const uploadLimiter = () => createRateLimiter({ windowMs, limit: uploadMax, by: 'visitor' });
  // Workspace file uploads carry raw image/PDF bytes, so they (and listing photos) are mounted before the
  // JSON-only pipeline. They get the same CSRF check, their own (stricter) rate
  // limit, a 5 MB parser limited to the accepted types, and content sniffing in the service.
  api.post(
    '/workspaces/:workspaceId/files',
    uploadLimiter(),
    csrfProtection(config),
    requireWorkspace(prisma, 'files:upload'),
    express.raw({ type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], limit: '5mb' }),
    async (req, res) => {
      const file = await workspaceServices.organize.upload(req.workspace!, req.body, req.get('content-type'), req.get('x-file-name'));
      res.status(201).json({ data: file });
    },
  );
  // Listing photos: the same pipeline for a business's members, images only.
  api.post(
    '/organizations/:orgId/photos',
    uploadLimiter(),
    csrfProtection(config),
    requireOrgPermission(prisma, 'venues:write'),
    express.raw({ type: [...LISTING_PHOTO_MIME_TYPES], limit: '5mb' }),
    async (req, res) => sendData(res, 201, await photos.upload(businessActor(req), req.body, req.get('content-type'))),
  );
  api.use(requireJsonContentType);
  api.use(express.json({ limit: config.bodyLimit, strict: true }));
  api.use(csrfProtection(config));

  const authLimiter = createRateLimiter({ windowMs, limit: authMax, by: 'address' });
  api.use('/auth', authRouter(auth, config, authLimiter));
  api.use('/organizations', organizationRouter(orgs, prisma));
  api.use('/organizations', manageBookingRouter(bookings, prisma));
  api.use('/organizations', supplierRouter(suppliers, prisma));
  api.use('/organizations', businessRouter(business, prisma));
  api.use('/destinations', destinationRouter(prisma));
  api.use('/venues', venuePeriodRouter(instant));
  api.use('/venues', venueRouter(venues));
  api.use('/vendors', optionAvailabilityRouter(instant));
  api.use('/vendors', vendorRouter(vendors));
  api.use('/me/selections', selectionRouter(prisma));
  const mayBook = requireVerifiedEmail(config);
  api.use('/booking-requests', bookingRequestRouter(bookings, mayBook));
  api.use('/flights', flightRouter(flightDesk));
  api.use('/bookings/flight', flightBookingRouter(flightBookings, mayBook));
  api.use('/bookings', instantBookingRouter(instant, mayBook));
  api.use('/bookings', bookingRouter(bookings));
  api.use('/events', eventRouter(bookings));
  api.use('/admin', adminRouter(prisma));
  api.use('/workspaces', workspaceRouter(prisma, workspaceServices));
  api.use('/invitations', invitationRouter(workspaceServices));
  // Guests answer from a phone network that may share one address among many: the limit is their own, or the larger shared one.
  api.use('/rsvp', rsvpRouter(new RsvpService(prisma, clock), createRateLimiter({ windowMs, limit: Math.min(max, MAX_ANSWERS), sharedLimit: addressMax, by: 'visitor', headers: false })));
  api.use('/me', meRouter(workspaceServices));

  app.use(API_PREFIX, api);
  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
