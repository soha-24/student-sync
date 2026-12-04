import crypto from 'node:crypto';
import type { Role, UserAccount } from '../types/index.ts';
import { env } from '../config/env.ts';
import { SESSION_TTL_MS } from '../constants/index.ts';

export interface SessionClaims {
  jti: string;
  sub: string;
  tenantId: string;
  role: Role;
  exp: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

export function base64UrlDecode(input: string): string {
  const padded = input + '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded.replaceAll('-', '+').replaceAll('_', '/'), 'base64').toString('utf-8');
}

export function signSessionToken(user: UserAccount, secret = env.authSecret): string {
  const claims: SessionClaims = {
    jti: crypto.randomUUID(),
    sub: user.id,
    tenantId: user.tenantId,
    role: user.role,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payload = base64UrlEncode(JSON.stringify(claims));
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', secret).update(payload).digest(),
  );
  return `${payload}.${sig}`;
}

export function verifySignedToken(token: string, secret = env.authSecret): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', secret).update(payload).digest(),
  );
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const claims = JSON.parse(base64UrlDecode(payload)) as SessionClaims;
    if (!claims.sub || !claims.jti || !claims.tenantId || !claims.exp || Date.now() > claims.exp) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}
