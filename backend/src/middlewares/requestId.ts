import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface RequestWithId extends Request {
  requestId?: string;
}

export function requestIdMiddleware(req: RequestWithId, res: Response, next: NextFunction): void {
  const headerId = req.headers['x-request-id'];
  const id = typeof headerId === 'string' && headerId.trim() ? headerId.trim().slice(0, 64) : `req-${crypto.randomUUID().slice(0, 12)}`;
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}
