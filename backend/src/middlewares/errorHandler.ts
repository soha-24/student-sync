import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.ts';
import { logger } from '../config/logger.ts';
import { ERROR_CODES } from '../constants/index.ts';
import { AppError } from '../utils/AppError.ts';
import type { RequestWithId } from './requestId.ts';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = (req as RequestWithId).requestId;

  if (err instanceof AppError) {
    res.status(err.status).json({
      success: false,
      message: err.message,
      error: err.message,
      code: err.code,
      requestId,
      errors: err.errors,
    });
    return;
  }

  // Handle Mongoose duplicate key errors safely without leaking raw collection internals
  if (typeof err === 'object' && err !== null && 'code' in err && (err as { code: number }).code === 11000) {
    res.status(409).json({
      success: false,
      message: 'A conflicting record already exists.',
      error: 'A conflicting record already exists.',
      code: ERROR_CODES.CONFLICT,
      requestId,
      errors: [],
    });
    return;
  }

  logger.error('Unhandled API error', {
    requestId,
    method: req.method,
    path: req.path,
    errorMessage: err instanceof Error ? err.message : 'Unknown error',
    ...(env.nodeEnv !== 'production' && err instanceof Error ? { stack: err.stack } : {}),
  });

  const message =
    env.nodeEnv === 'production'
      ? 'An unexpected server error occurred.'
      : err instanceof Error
        ? err.message
        : 'An unexpected server error occurred.';

  res.status(500).json({
    success: false,
    message,
    error: message,
    code: ERROR_CODES.INTERNAL_ERROR,
    requestId,
    errors: [],
  });
}
