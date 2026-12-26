import { z } from 'zod';
import { ORG_ROLES } from '../authz/permissions.js';
import { isoDateTimeSchema, uuidSchema } from './common.js';

export const organizationKindSchema = z.enum(['VENUE_OPERATOR', 'VENDOR', 'EVENT_PLANNER']);
export const orgRoleSchema = z.enum(ORG_ROLES);

export const createOrganizationRequestSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
    kind: organizationKindSchema,
  })
  .strict();

export const organizationSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  slug: z.string(),
  kind: organizationKindSchema,
  createdAt: isoDateTimeSchema,
  myRole: orgRoleSchema,
});

export const organizationMemberSchema = z.object({
  userId: uuidSchema,
  displayName: z.string(),
  email: z.string(),
  role: orgRoleSchema,
  joinedAt: isoDateTimeSchema,
});
