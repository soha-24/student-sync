import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.ts';
import { SESSION_COOKIE_NAME, SESSION_TTL_MS } from '../constants/index.ts';
import type { AuthenticatedRequest } from '../middlewares/auth.ts';
import * as authService from '../services/authService.ts';

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await authService.login(String(req.body.email), String(req.body.password));
    res.cookie(SESSION_COOKIE_NAME, result.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.nodeEnv === 'production',
      path: '/',
      maxAge: SESSION_TTL_MS,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function logout(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await authService.logout(req.sessionClaims);
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function me(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const data = await authService.getMe(req.authUser!);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function resetRequest(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await authService.requestPasswordReset(String(req.body.email));
    res.json({ ok: result.ok, message: result.message });
  } catch (err) {
    next(err);
  }
}

export async function resetConfirm(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await authService.confirmPasswordReset(
      String(req.body.token),
      String(req.body.newPassword),
    );
    res.json({ ok: true, message: 'Your password has been updated. You may now sign in.' });
  } catch (err) {
    next(err);
  }
}
