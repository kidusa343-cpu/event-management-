import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { HEADERS } from '@event-platform/shared';

const SAFE_ID = /^[A-Za-z0-9._-]{8,128}$/;

/** Propagates a well-formed inbound X-Request-Id, otherwise generates one (prevents log injection). */
export const requestId: RequestHandler = (req, res, next) => {
  const inbound = req.get(HEADERS.requestId);
  req.requestId = inbound && SAFE_ID.test(inbound) ? inbound : randomUUID();
  res.setHeader(HEADERS.requestId, req.requestId);
  next();
};
