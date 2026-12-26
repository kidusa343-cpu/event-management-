import { z } from 'zod';

export const uuidSchema = z.uuid({ message: 'Must be a valid UUID' });

export const PAGINATION = { defaultLimit: 20, maxLimit: 100 } as const;

export const paginationQuerySchema = z
  .object({
    cursor: uuidSchema.optional(),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(PAGINATION.maxLimit)
      .default(PAGINATION.defaultLimit),
  })
  .strict();
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const orgIdParamsSchema = z.object({ orgId: uuidSchema }).strict();

/** ISO-8601 timestamp string as serialized by the API. */
export const isoDateTimeSchema = z.iso.datetime({ offset: true });
