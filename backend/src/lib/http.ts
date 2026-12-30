import type { Request, Response } from 'express';
import { HEADERS, IDEMPOTENCY_KEY_RE } from '@event-platform/shared';
import type { z } from 'zod';
import { Errors, zodIssuesToDetails } from './errors.js';

/** Parse untrusted input with a shared schema; throws a 400 AppError with field paths. */
export function parseInput<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw Errors.validation(zodIssuesToDetails(result.error));
  return result.data;
}

/** The key that makes a repeated booking request the same booking. */
export function idempotencyKey(req: Request): string {
  const key = req.get(HEADERS.idempotencyKey);
  if (!key || !IDEMPOTENCY_KEY_RE.test(key)) {
    throw Errors.validation([{ path: 'Idempotency-Key', message: 'Header must be 16–128 URL-safe characters' }]);
  }
  return key;
}

export function sendData(res: Response, status: number, data: unknown): void {
  res.status(status).json({ data });
}

export function sendPage(
  res: Response,
  items: readonly unknown[],
  page: { nextCursor: string | null; limit: number },
): void {
  res.status(200).json({ data: items, page });
}

/** Cursor pagination helper: fetch limit+1 rows, return items and next cursor. */
export function toPage<T extends { id: string }>(rows: readonly T[], limit: number) {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : [...rows];
  const last = items.at(-1);
  return { items, nextCursor: hasMore && last ? last.id : null };
}

/**
 * Listings as customers see them. They may be kept, but never shown again without asking whether they
 * still hold: a published, edited or withdrawn listing is right for the very next visitor. Unchanged
 * answers cost a few bytes (304).
 */
export const FRESH = 'no-cache';
