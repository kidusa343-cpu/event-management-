import { z } from 'zod';
import { isoDateTimeSchema, uuidSchema } from './common.js';

export const auditLogSchema = z.object({
  id: uuidSchema,
  action: z.string(),
  actorUserId: uuidSchema.nullable(),
  organizationId: uuidSchema.nullable(),
  targetType: z.string().nullable(),
  targetId: z.string().nullable(),
  requestId: z.string().nullable(),
  createdAt: isoDateTimeSchema,
});
