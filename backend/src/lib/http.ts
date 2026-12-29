import type { Response } from 'express';
import type { z } from 'zod';
import { Errors, zodIssuesToDetails } from './errors.js';

/** Parse untrusted input with a shared schema; throws a 400 AppError with field paths. */
export function parseInput<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw Errors.validation(zodIssuesToDetails(result.error));
  return result.data;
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
