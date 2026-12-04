import type { NextFunction, Request, Response } from 'express';
import { logger } from '../config/logger.ts';
import type { RequestWithId } from './requestId.ts';

export function requestLoggerMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  res.on('finish', () => {
    if (!req.path.startsWith('/api')) return;
    logger.info('HTTP request', {
      requestId: (req as RequestWithId).requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Date.now() - start,
    });
  });
  next();
}
