import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';
import { API_PREFIX } from '@event-platform/shared';
import type { AppConfig } from './config/env.js';
import { systemClock, type Clock } from './lib/clock.js';
import type { Logger } from './lib/logger.js';
import type { PrismaClient } from './lib/prisma.js';
import { authenticate } from './middleware/authenticate.js';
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
import { selectionRouter } from './modules/selections/selection.routes.js';
import { VenueService } from './modules/venues/venue.service.js';
import { venueRouter } from './modules/venues/venue.routes.js';
import { VendorDiscoveryService } from './modules/vendors/vendor.service.js';
import { vendorRouter } from './modules/vendors/vendor.routes.js';
import { OrganizationService } from './modules/organizations/organization.service.js';
import { requireWorkspace } from './modules/workspaces/access.js';
import { NotificationService } from './modules/workspaces/notification.service.js';
import { OrganizeService } from './modules/workspaces/organize.service.js';
import { PeopleService } from './modules/workspaces/people.service.js';
import { PlanService } from './modules/workspaces/plan.service.js';
import { SuggestionService } from './modules/workspaces/suggestion.service.js';
import { WorkspaceService } from './modules/workspaces/workspace.service.js';
import { invitationRouter, meRouter, workspaceRouter, type WorkspaceServices } from './modules/workspaces/workspace.routes.js';

export interface AppDeps {
  config: AppConfig;
  prisma: PrismaClient;
  logger: Logger;
  mailer: Mailer;
  clock?: Clock;
}

/** Pure composition root: builds the Express app without binding a port (testable). */
export function createApp({ config, prisma, logger, mailer, clock = systemClock }: AppDeps): Express {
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
  const plan = new PlanService(prisma, clock);
  const instant = new InstantBookingService(prisma, clock, plan);
  const suppliers = new SupplierService(prisma, clock);
  const organize = new OrganizeService(prisma, clock);
  const workspaceServices: WorkspaceServices = {
    workspaces: new WorkspaceService(prisma, plan, clock),
    plan,
    organize,
    people: new PeopleService(prisma, clock, config.appBaseUrl),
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
          path: req.url.split('?')[0],
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  const api = express.Router();
  api.use('/health', health);
  api.use(createRateLimiter({ windowMs: config.rateLimit.windowMs, limit: config.rateLimit.max }));
  // Workspace file uploads carry raw image/PDF bytes, so they are the one route mounted before the
  // JSON-only pipeline. They get the same authentication and CSRF checks, their own (stricter) rate
  // limit, a 5 MB parser limited to the accepted types, and content sniffing in the service.
  api.post(
    '/workspaces/:workspaceId/files',
    createRateLimiter({ windowMs: config.rateLimit.windowMs, limit: config.rateLimit.uploadMax }),
    cookieParser(),
    authenticate(sessions),
    csrfProtection(config),
    requireWorkspace(prisma, 'files:upload'),
    express.raw({ type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], limit: '5mb' }),
    async (req, res) => {
      const file = await workspaceServices.organize.upload(req.workspace!, req.body, req.get('content-type'), req.get('x-file-name'));
      res.status(201).json({ data: file });
    },
  );
  api.use(requireJsonContentType);
  api.use(express.json({ limit: config.bodyLimit, strict: true }));
  api.use(cookieParser());
  api.use(authenticate(sessions));
  api.use(csrfProtection(config));

  const authLimiter = createRateLimiter({ windowMs: config.rateLimit.windowMs, limit: config.rateLimit.authMax });
  api.use('/auth', authRouter(auth, config, authLimiter));
  api.use('/organizations', organizationRouter(orgs, prisma));
  api.use('/organizations', manageBookingRouter(bookings, prisma));
  api.use('/organizations', supplierRouter(suppliers, prisma));
  api.use('/venues', venuePeriodRouter(instant));
  api.use('/venues', venueRouter(venues));
  api.use('/vendors', optionAvailabilityRouter(instant));
  api.use('/vendors', vendorRouter(vendors));
  api.use('/me/selections', selectionRouter(prisma));
  api.use('/booking-requests', bookingRequestRouter(bookings));
  api.use('/bookings', instantBookingRouter(instant));
  api.use('/bookings', bookingRouter(bookings));
  api.use('/events', eventRouter(bookings));
  api.use('/admin', adminRouter(prisma));
  api.use('/workspaces', workspaceRouter(prisma, workspaceServices));
  api.use('/invitations', invitationRouter(workspaceServices));
  api.use('/me', meRouter(workspaceServices));

  app.use(API_PREFIX, api);
  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
