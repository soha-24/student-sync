import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../middlewares/auth.ts';
import * as adminService from '../services/adminService.ts';
import { listAuditEvents } from '../services/auditService.ts';

function actorOf(req: AuthenticatedRequest) {
  return {
    id: req.authUser!.id,
    name: req.authUser!.name,
    tenantId: req.authUser!.tenantId,
  };
}

export async function dashboard(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await adminService.getAdminDashboard(req.authUser!.tenantId));
  } catch (err) {
    next(err);
  }
}

export async function classRoster(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    res.json(
      await adminService.getAdminClassRoster(
        req.authUser!.tenantId,
        String(req.params.classId),
        date,
      ),
    );
  } catch (err) {
    next(err);
  }
}

export async function listStudents(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const classId = typeof req.query.classId === 'string' ? req.query.classId : undefined;
    const status =
      req.query.status === 'Active' || req.query.status === 'Inactive'
        ? req.query.status
        : undefined;
    res.json(
      await adminService.listAdminStudents(req.authUser!.tenantId, {
        search,
        classId,
        status,
      }),
    );
  } catch (err) {
    next(err);
  }
}

export async function createStudent(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const data = await adminService.createAdminStudent(actorOf(req), {
      studentCode: String(req.body.studentCode),
      name: String(req.body.name),
      classId: String(req.body.classId),
    });
    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
}

export async function updateStudent(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const data = await adminService.updateAdminStudent(actorOf(req), String(req.params.id), {
      status: req.body?.status,
      name: req.body?.name,
      classId: req.body?.classId,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function listParents(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await adminService.listAdminParents(req.authUser!.tenantId));
  } catch (err) {
    next(err);
  }
}

export async function linkParent(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await adminService.linkAdminParent(actorOf(req), {
      guardianName: String(req.body.guardianName),
      guardianEmail: String(req.body.guardianEmail),
      studentId: String(req.body.studentId),
      relationship: req.body?.relationship ? String(req.body.relationship) : undefined,
    });
    if (result.idempotent) {
      res.json({ link: result.link, idempotent: true });
      return;
    }
    res.status(201).json({ link: result.link });
  } catch (err) {
    next(err);
  }
}

export async function updateParentLink(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const data = await adminService.updateAdminParentLink(
      actorOf(req),
      String(req.params.id),
      {
        action: req.body.action,
        reason: req.body?.reason ? String(req.body.reason) : undefined,
      },
    );
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function listTeachers(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await adminService.listAdminTeachers(req.authUser!.tenantId));
  } catch (err) {
    next(err);
  }
}

export async function createTeacher(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const data = await adminService.createAdminTeacher(actorOf(req), {
      name: String(req.body.name),
      email: String(req.body.email),
      classId: String(req.body.classId),
      subject: req.body?.subject ? String(req.body.subject) : undefined,
    });
    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
}

export async function updateTeacher(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const data = await adminService.updateAdminTeacher(actorOf(req), String(req.params.id), {
      active: req.body?.active,
      assignClassId: req.body?.assignClassId ? String(req.body.assignClassId) : undefined,
      subject: req.body?.subject ? String(req.body.subject) : undefined,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function listClasses(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await adminService.listAdminClasses(req.authUser!.tenantId));
  } catch (err) {
    next(err);
  }
}

export async function createClass(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const data = await adminService.createAdminClass(actorOf(req), {
      name: String(req.body.name),
      homeroomTeacherName: String(req.body.homeroomTeacherName),
      sessionType: req.body?.sessionType ? String(req.body.sessionType) : undefined,
      cutoffTime: req.body?.cutoffTime ? String(req.body.cutoffTime) : undefined,
    });
    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
}

export async function updateClass(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const data = await adminService.updateAdminClass(actorOf(req), String(req.params.id), {
      active: req.body?.active,
    });
    res.json(data);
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
    res.json(
      await adminService.getAdminReports(req.authUser!.tenantId, {
        classId: typeof req.query.classId === 'string' ? req.query.classId : undefined,
        range: typeof req.query.range === 'string' ? req.query.range : undefined,
      }),
    );
  } catch (err) {
    next(err);
  }
}

export async function exportReport(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(
      await adminService.exportAdminReport(actorOf(req), {
        format: req.body?.format,
        scopeLabel: req.body?.scopeLabel,
        rangeLabel: req.body?.rangeLabel,
        recordCount: req.body?.recordCount,
      }),
    );
  } catch (err) {
    next(err);
  }
}

export async function audit(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const events = await listAuditEvents(req.authUser!.tenantId);
    res.json({ events });
  } catch (err) {
    next(err);
  }
}
