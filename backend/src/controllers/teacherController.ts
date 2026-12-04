import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../middlewares/auth.ts';
import * as teacherService from '../services/teacherService.ts';

export async function listClasses(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await teacherService.listTeacherClasses(req.authUser!));
  } catch (err) {
    next(err);
  }
}

export async function getRoster(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const classId = typeof req.query.classId === 'string' ? req.query.classId : '';
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    res.json(await teacherService.getTeacherRoster(req.authUser!, classId, date));
  } catch (err) {
    next(err);
  }
}

export async function submitAttendance(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await teacherService.submitTeacherAttendance(req.authUser!, {
      classId: String(req.body.classId),
      date: String(req.body.date),
      idempotencyKey: req.body?.idempotencyKey ? String(req.body.idempotencyKey) : undefined,
      entries: req.body.entries,
    });
    if (result.idempotent) {
      res.json({
        session: result.session,
        savedCount: result.savedCount,
        idempotent: true,
      });
      return;
    }
    res.status(201).json({
      session: result.session,
      savedCount: result.savedCount,
    });
  } catch (err) {
    next(err);
  }
}

export async function history(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(
      await teacherService.getTeacherHistory(req.authUser!, {
        classId: typeof req.query.classId === 'string' ? req.query.classId : undefined,
        date: typeof req.query.date === 'string' ? req.query.date : undefined,
      }),
    );
  } catch (err) {
    next(err);
  }
}

export async function correctAttendance(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(
      await teacherService.correctTeacherAttendance(
        req.authUser!,
        String(req.params.recordId),
        {
          status: req.body.status,
          reason: String(req.body.reason),
          expectedUpdatedAt: req.body?.expectedUpdatedAt
            ? String(req.body.expectedUpdatedAt)
            : undefined,
        },
      ),
    );
  } catch (err) {
    next(err);
  }
}

export async function reports(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const classId = typeof req.query.classId === 'string' ? req.query.classId : undefined;
    res.json(await teacherService.getTeacherReports(req.authUser!, classId));
  } catch (err) {
    next(err);
  }
}
