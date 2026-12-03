import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Role, UserAccount } from '../src/types.ts';
import { getDb, sanitizeUser, saveDb } from './store.ts';

const RUNTIME_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');
export const SESSION_COOKIE_NAME = 'school_sync_session';

export interface SessionClaims {
  jti: string;
  sub: string;
  tenantId: string;
  role: Role;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  authUser?: UserAccount;
  sessionClaims?: SessionClaims;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(input: string): string {
  const padded = input + '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded.replaceAll('-', '+').replaceAll('_', '/'), 'base64').toString('utf-8');
}

export function createSessionToken(user: UserAccount): string {
  const claims: SessionClaims = {
    jti: crypto.randomUUID(),
    sub: user.id,
    tenantId: user.tenantId,
    role: user.role,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
  };
  const payload = base64UrlEncode(JSON.stringify(claims));
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', RUNTIME_SECRET).update(payload).digest(),
  );
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', RUNTIME_SECRET).update(payload).digest(),
  );
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const claims = JSON.parse(base64UrlDecode(payload)) as SessionClaims;
    if (!claims.sub || !claims.exp || Date.now() > claims.exp) {
      return null;
    }
    const db = getDb();
    if (db.revokedTokens.includes(claims.jti)) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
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

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const claims = verifySessionToken(token);
  if (!claims) {
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    return;
  }
  const db = getDb();
  const user = db.users.find(
    (u) => u.id === claims.sub && u.tenantId === claims.tenantId && u.active,
  );
  if (!user) {
    res.status(401).json({ error: 'Account is inactive or unavailable.' });
    return;
  }
  req.authUser = sanitizeUser(user);
  req.sessionClaims = claims;
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      const db = getDb();
      db.auditEvents.unshift({
        id: `aud-${crypto.randomUUID().slice(0, 8)}`,
        tenantId: req.authUser.tenantId,
        timestamp: new Date().toISOString(),
        action: 'AUTHORIZATION_DENIED',
        actorId: req.authUser.id,
        actorName: req.authUser.name,
        actorRole: req.authUser.role,
        targetType: 'Route',
        targetId: req.path,
        summary: `Blocked ${req.authUser.role} access to ${req.method} ${req.path}`,
      });
      saveDb();
      res.status(403).json({ error: 'Access denied for your account role.' });
      return;
    }
    next();
  };
}

// Simple per-IP login rate limiter
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 25) {
    return false;
  }
  entry.count += 1;
  return true;
}
