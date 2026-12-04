import type { NextFunction, Request, Response } from 'express';
import type { Role, UserAccount } from '../types/index.ts';
import { getRepository } from '../config/database.ts';
import { ERROR_CODES, SESSION_COOKIE_NAME } from '../constants/index.ts';
import { recordAudit } from '../services/auditService.ts';
import { sanitizeUser } from '../services/authService.ts';
import { AppError } from '../utils/AppError.ts';
import { verifySignedToken, type SessionClaims } from '../utils/crypto.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: UserAccount;
  sessionClaims?: SessionClaims;
}

export function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

export function extractTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractTokenFromRequest(req);
    if (!token) {
      throw new AppError(
        401,
        'Authentication required. Please sign in.',
        ERROR_CODES.UNAUTHORIZED,
      );
    }

    const claims = verifySignedToken(token);
    if (!claims) {
      throw new AppError(
        401,
        'Your session has expired. Please sign in again.',
        ERROR_CODES.UNAUTHORIZED,
      );
    }

    const repo = getRepository();
    const revoked = await repo.isTokenRevoked(claims.jti);
    if (revoked) {
      throw new AppError(
        401,
        'Your session has expired. Please sign in again.',
        ERROR_CODES.UNAUTHORIZED,
      );
    }

    const user = await repo.findUserById(claims.tenantId, claims.sub);
    if (!user || !user.active) {
      throw new AppError(401, 'Account is inactive or unavailable.', ERROR_CODES.UNAUTHORIZED);
    }

    req.authUser = sanitizeUser(user);
    req.sessionClaims = claims;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: Role[]) {
  return async (
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      if (!req.authUser) {
        throw new AppError(401, 'Authentication required.', ERROR_CODES.UNAUTHORIZED);
      }
      if (!roles.includes(req.authUser.role)) {
        await recordAudit({
          tenantId: req.authUser.tenantId,
          action: 'AUTHORIZATION_DENIED',
          actorId: req.authUser.id,
          actorName: req.authUser.name,
          actorRole: req.authUser.role,
          targetType: 'Route',
          targetId: req.path,
          summary: `Blocked ${req.authUser.role} access to ${req.method} ${req.path}`,
        });
        throw new AppError(
          403,
          'Access denied for your account role.',
          ERROR_CODES.FORBIDDEN,
        );
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
