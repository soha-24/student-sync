import crypto from 'node:crypto';
import type { UserAccount } from '../types/index.ts';
import { getRepository } from '../config/database.ts';
import { DEFAULT_TENANT_ID, ERROR_CODES, PASSWORD_RESET_TTL_MS } from '../constants/index.ts';
import type { StoredUser } from '../models/domain.ts';
import { AppError } from '../utils/AppError.ts';
import {
  hashPassword,
  hashToken,
  signSessionToken,
  verifyPassword,
  type SessionClaims,
} from '../utils/crypto.ts';
import { recordAudit } from './auditService.ts';

export function sanitizeUser(user: StoredUser): UserAccount {
  const { passwordHash: _ignored, ...safe } = user;
  return safe;
}

export async function login(emailInput: string, password: string) {
  const repo = getRepository();
  const email = emailInput.trim().toLowerCase();
  const user = await repo.findUserByEmailGlobal(email);
  const fallbackTenantId = user?.tenantId || DEFAULT_TENANT_ID;

  if (!user || !verifyPassword(password, user.passwordHash)) {
    await recordAudit({
      tenantId: fallbackTenantId,
      action: 'USER_LOGIN_FAILURE',
      actorId: user?.id || 'anonymous',
      actorName: email,
      actorRole: user?.role || 'unknown',
      targetType: 'Session',
      targetId: email,
      summary: `Failed sign-in attempt for ${email}`,
    });
    throw new AppError(401, 'Invalid email or password.', ERROR_CODES.UNAUTHORIZED);
  }

  if (!user.active) {
    throw new AppError(
      403,
      'This account has been deactivated. Contact the school administrator.',
      ERROR_CODES.FORBIDDEN,
    );
  }

  const safeUser = sanitizeUser(user);
  const token = signSessionToken(safeUser);
  const tenant = await repo.getTenant(user.tenantId);

  await recordAudit({
    tenantId: user.tenantId,
    action: 'USER_LOGIN_SUCCESS',
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role === 'admin' ? 'Admin' : user.role === 'teacher' ? 'Teacher' : 'Parent',
    targetType: 'Session',
    targetId: user.id,
    summary: `${user.name} signed in to ${user.role} panel`,
  });

  return { user: safeUser, token, tenant };
}

export async function logout(claims: SessionClaims | undefined): Promise<void> {
  if (!claims?.jti) return;
  const repo = getRepository();
  await repo.revokeToken({
    jti: claims.jti,
    tenantId: claims.tenantId,
    expiresAt: new Date(claims.exp).toISOString(),
  });
}

export async function getMe(user: UserAccount) {
  const tenant = await getRepository().getTenant(user.tenantId);
  return { user, tenant };
}

export async function requestPasswordReset(
  emailInput: string,
): Promise<{ ok: true; message: string; issuedToken?: string }> {
  const repo = getRepository();
  const email = emailInput.trim().toLowerCase();
  const user = await repo.findUserByEmailGlobal(email);

  if (user && user.active) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    await repo.createPasswordResetToken({
      id: `rst-${crypto.randomUUID().slice(0, 8)}`,
      tenantId: user.tenantId,
      userId: user.id,
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(now + PASSWORD_RESET_TTL_MS).toISOString(),
      createdAt: new Date(now).toISOString(),
    });

    await recordAudit({
      tenantId: user.tenantId,
      action: 'PASSWORD_RESET_REQUESTED',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      targetType: 'User',
      targetId: user.id,
      summary: `Password reset link issued for ${user.email}`,
    });
  }

  return {
    ok: true,
    message: 'If an active account matches this email, a reset link has been sent.',
  };
}

export async function confirmPasswordReset(rawToken: string, newPassword: string): Promise<void> {
  const repo = getRepository();
  const tokenRecord = await repo.findValidPasswordResetToken(hashToken(rawToken));
  if (!tokenRecord) {
    throw new AppError(
      400,
      'Password reset token is invalid or has expired.',
      ERROR_CODES.BAD_REQUEST,
    );
  }

  const user = await repo.findUserById(tokenRecord.tenantId, tokenRecord.userId);
  if (!user || !user.active) {
    throw new AppError(
      400,
      'Password reset token is invalid or account is inactive.',
      ERROR_CODES.BAD_REQUEST,
    );
  }

  await repo.updateUser(user.tenantId, user.id, {
    passwordHash: hashPassword(newPassword),
  });
  await repo.markPasswordResetTokenUsed(tokenRecord.id, new Date().toISOString());

  await recordAudit({
    tenantId: user.tenantId,
    action: 'PASSWORD_RESET_COMPLETED',
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    targetType: 'User',
    targetId: user.id,
    summary: `Password reset completed for ${user.email}`,
  });
}
