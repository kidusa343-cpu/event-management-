import type { RequestHandler } from 'express';
import { hasPermission, orgIdParamsSchema, type Permission, type PlatformRole } from '@event-platform/shared';
import type { AppConfig } from '../config/env.js';
import type { PrismaClient } from '../lib/prisma.js';
import { Errors } from '../lib/errors.js';
import { parseInput } from '../lib/http.js';

export const requireAuth: RequestHandler = (req, _res, next) => {
  next(req.auth ? undefined : Errors.unauthenticated());
};

/** Booking takes a confirmed address, as long as the platform can send the mail that confirms one. */
export function requireVerifiedEmail({ emailDelivery }: Pick<AppConfig, 'emailDelivery'>): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) return next(Errors.unauthenticated());
    next(emailDelivery === 'off' || req.auth.user.emailVerifiedAt ? undefined : Errors.emailNotVerified());
  };
}

export function requirePlatformRole(role: PlatformRole): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) return next(Errors.unauthenticated());
    next(req.auth.user.platformRole === role ? undefined : Errors.forbidden());
  };
}

/**
 * Object-level authorization for organization-scoped routes (`:orgId`).
 * Non-members get 404 (no existence oracle); members without the permission get 403.
 */
export function requireOrgPermission(prisma: PrismaClient, permission: Permission): RequestHandler {
  return async (req, _res, next) => {
    if (!req.auth) return next(Errors.unauthenticated());
    const { orgId } = parseInput(orgIdParamsSchema, { orgId: req.params['orgId'] });
    const membership = await prisma.membership.findUnique({
      where: { organizationId_userId: { organizationId: orgId, userId: req.auth.user.id } },
      select: { organizationId: true, role: true },
    });
    if (!membership) return next(Errors.notFound('Organization'));
    if (!hasPermission(membership.role, permission)) return next(Errors.forbidden());
    req.membership = membership;
    next();
  };
}
