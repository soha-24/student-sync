import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../middlewares/auth.ts';
import * as parentService from '../services/parentService.ts';

export async function overview(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(
      await parentService.getParentOverview(req.authUser!, {
        studentId: typeof req.query.studentId === 'string' ? req.query.studentId : undefined,
        month: typeof req.query.month === 'string' ? req.query.month : undefined,
      }),
    );
  } catch (err) {
    next(err);
  }
}

export async function notifications(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await parentService.listParentNotifications(req.authUser!));
  } catch (err) {
    next(err);
  }
}

export async function markNotificationRead(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(
      await parentService.markParentNotificationRead(req.authUser!, String(req.params.id)),
    );
  } catch (err) {
    next(err);
  }
}

export async function markAllNotificationsRead(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await parentService.markAllParentNotificationsRead(req.authUser!));
  } catch (err) {
    next(err);
  }
}
