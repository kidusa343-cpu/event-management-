import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AppError, Errors, isDatabaseUnavailable, prismaErrorCode } from '../../src/lib/errors.js';
import { createLogger } from '../../src/lib/logger.js';
import { errorHandler, mapError, notFoundHandler } from '../../src/middleware/error-handler.js';
import { requestId } from '../../src/middleware/request-id.js';

describe('FND-ERR-01 mapError', () => {
  it('maps AppError as-is', () => {
    expect(mapError(Errors.forbidden())).toMatchObject({ status: 403, code: 'FORBIDDEN', expected: true });
    expect(mapError(new AppError(409, 'CONFLICT', 'x', [{ path: 'a', message: 'b' }])).details).toEqual([{ path: 'a', message: 'b' }]);
  });

  it('maps ZodError to 400 with field paths', () => {
    const r = z.object({ a: z.object({ b: z.number() }) }).safeParse({ a: { b: 'x' } });
    const mapped = mapError(r.error);
    expect(mapped).toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
    expect(mapped.details?.[0]?.path).toBe('a.b');
  });

  it.each([
    ['entity.parse.failed', 400, 'MALFORMED_JSON'],
    ['entity.too.large', 413, 'PAYLOAD_TOO_LARGE'],
    ['encoding.unsupported', 415, 'UNSUPPORTED_MEDIA_TYPE'],
    ['charset.unsupported', 415, 'UNSUPPORTED_MEDIA_TYPE'],
  ])('maps body-parser %s → %i', (type, status, code) => {
    expect(mapError(Object.assign(new Error('x'), { type }))).toMatchObject({ status, code });
  });

  it.each([
    ['P2002', 409, 'CONFLICT'],
    ['P2025', 404, 'NOT_FOUND'],
    ['P1001', 503, 'SERVICE_UNAVAILABLE'],
    ['P2024', 503, 'SERVICE_UNAVAILABLE'],
    ['P2028', 503, 'SERVICE_UNAVAILABLE'],
  ])('maps Prisma %s → %i', (code, status, errorCode) => {
    expect(mapError(Object.assign(new Error('db'), { code }))).toMatchObject({ status, code: errorCode });
  });

  it('maps connection-pool exhaustion to 503 (overload, not a bug)', () => {
    expect(mapError(new Error('timeout exceeded when trying to connect'))).toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
    // The database did not answer in time, or went away in the middle (a hosted one falling asleep).
    expect(mapError(new Error('Connection terminated due to connection timeout'))).toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
    expect(mapError(new Error('Connection terminated unexpectedly'))).toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
  });

  it('maps an unreachable database to 503 whether Prisma reports P1001 or P2010 (raw query)', () => {
    // Shapes captured from Prisma 7 + @prisma/adapter-pg with Postgres stopped (2026-12-21 /venues outage).
    const adapterError = (kind: string) => ({ driverAdapterError: { name: 'DriverAdapterError', cause: { kind, host: '127.0.0.1', port: 5433 } } });
    for (const code of ['P1001', 'P2010']) {
      const err = Object.assign(new Error("Can't reach database server"), { code, meta: adapterError('DatabaseNotReachable') });
      expect(mapError(err)).toEqual({ status: 503, code: 'SERVICE_UNAVAILABLE', message: 'Service temporarily unavailable', expected: false });
    }
    for (const kind of ['ConnectionClosed', 'SocketTimeout', 'TooManyConnections']) {
      expect(mapError(Object.assign(new Error('x'), { code: 'P2010', meta: adapterError(kind) }))).toMatchObject({ status: 503 });
    }
  });

  it('keeps database misconfiguration and query bugs as unexpected 500s', () => {
    const adapterError = (kind: string) => ({ driverAdapterError: { cause: { kind } } });
    for (const kind of ['AuthenticationFailed', 'DatabaseDoesNotExist', 'TableDoesNotExist', 'ColumnNotFound', 'postgres']) {
      expect(mapError(Object.assign(new Error('x'), { code: 'P2010', meta: adapterError(kind) }))).toMatchObject({
        status: 500,
        code: 'INTERNAL_ERROR',
        expected: false,
      });
    }
    expect(isDatabaseUnavailable(null)).toBe(false);
    expect(isDatabaseUnavailable({ meta: { driverAdapterError: { cause: { kind: 5 } } } })).toBe(false);
  });

  it('maps anything else to an unexpected 500', () => {
    expect(mapError(new Error('boom'))).toMatchObject({ status: 500, code: 'INTERNAL_ERROR', expected: false });
    expect(mapError('string thrown')).toMatchObject({ status: 500 });
    expect(mapError(Object.assign(new Error('x'), { type: 'other' }))).toMatchObject({ status: 500 });
    expect(mapError(Object.assign(new Error('x'), { code: 'ECONNRESET' }))).toMatchObject({ status: 500 });
  });

  it('prismaErrorCode only recognizes P-codes', () => {
    expect(prismaErrorCode({ code: 'P2002' })).toBe('P2002');
    expect(prismaErrorCode({ code: 'ENOENT' })).toBeUndefined();
    expect(prismaErrorCode(null)).toBeUndefined();
    expect(prismaErrorCode({ code: 5 })).toBeUndefined();
  });
});

describe('SEC-API-06 errorHandler responses', () => {
  function appThrowing(err: unknown, beforeError?: express.RequestHandler) {
    const app = express();
    app.use(requestId);
    app.get('/boom', (req, res, next) => {
      if (beforeError) return beforeError(req, res, next);
      throw err;
    });
    app.use(notFoundHandler);
    app.use(errorHandler(createLogger({ level: 'silent' })));
    return app;
  }

  it('never leaks stack traces or internal messages on 500', async () => {
    const err = new Error('password=hunter2 at Database.connect (/srv/app/db.js:10:5)');
    const res = await request(appThrowing(err)).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body.error).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
      requestId: res.headers['x-request-id'],
    });
    expect(JSON.stringify(res.body)).not.toMatch(/hunter2|db\.js|stack/);
  });

  it('delegates to Express when headers were already sent', () => {
    const err = new Error('late failure');
    const next = vi.fn();
    const res = { headersSent: true, status: vi.fn(), json: vi.fn() };
    errorHandler(createLogger({ level: 'silent' }))(err, { requestId: 'r' } as never, res as never, next);
    expect(next).toHaveBeenCalledWith(err);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('includes validation details when present', async () => {
    const res = await request(appThrowing(Errors.validation([{ path: 'email', message: 'bad' }]))).get('/boom');
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ path: 'email', message: 'bad' }]);
  });
});
