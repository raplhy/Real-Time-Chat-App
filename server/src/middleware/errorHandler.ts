import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { AppError } from '../lib/AppError';
import type { ErrorEnvelope } from '../types/contracts';

function send(res: Response, status: number, error: ErrorEnvelope['error']): void {
  res.status(status).json({ error } satisfies ErrorEnvelope);
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    send(res, err.statusCode, {
      code: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }

  if (err instanceof ZodError) {
    const details = err.flatten().fieldErrors as Record<string, string[]>;
    send(res, 400, { code: 'VALIDATION_ERROR', message: 'Validation failed', details });
    return;
  }

  const e = err as { type?: string; name?: string; code?: unknown } | null;

  if (e && (e.type === 'entity.parse.failed' || e.type === 'entity.too.large')) {
    send(res, 400, {
      code: 'VALIDATION_ERROR',
      message: e.type === 'entity.too.large' ? 'Request body too large' : 'Malformed JSON body',
    });
    return;
  }

  if (e && e.name === 'CastError') {
    send(res, 400, { code: 'VALIDATION_ERROR', message: 'Invalid identifier' });
    return;
  }

  if (e && e.code === 11000) {
    send(res, 409, { code: 'CONFLICT', message: 'Resource already exists' });
    return;
  }

  if (env.NODE_ENV !== 'test') {
    console.error(err);
  }
  send(res, 500, { code: 'INTERNAL_ERROR', message: 'Internal server error' });
}
