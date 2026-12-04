import type { NextFunction, Request, Response } from 'express';
import { ERROR_CODES } from '../constants/index.ts';
import { AppError } from '../utils/AppError.ts';

interface RateWindow {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: {
  maxRequests: number;
  windowMs: number;
  message: string;
}) {
  const buckets = new Map<string, RateWindow>();

  const middleware = (req: Request, _res: Response, next: NextFunction): void => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const existing = buckets.get(key);

    if (!existing || now > existing.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      next(new AppError(429, options.message, ERROR_CODES.RATE_LIMITED));
      return;
    }

    existing.count += 1;
    next();
  };

  return Object.assign(middleware, {
    reset: () => buckets.clear(),
  });
}

export const authRateLimiter = createRateLimiter({
  maxRequests: 25,
  windowMs: 60_000,
  message: 'Too many login attempts. Please wait a minute and try again.',
});
