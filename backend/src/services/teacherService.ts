import type { AttendanceStatus, UserAccount } from '../types/index.ts';
import { getRepository } from '../config/database.ts';
import { ERROR_CODES } from '../constants/index.ts';
import {
  enqueueAttendanceNotification,
  processPendingOutboxEvents,
} from '../jobs/outboxWorker.ts';
import { AppError } from '../utils/AppError.ts';
import {
  calculateAttendanceRate,
  formatTime12h,
  validateAttendanceDate,
} from '../utils/dates.ts';
import { formatShortClass } from '../utils/strings.ts';
import { recordAudit } from './auditService.ts';

async function getPermittedAssignments(user: UserAccount) {
  const repo = getRepository();
  if (user.role === 'admin') {
    const activeClasses = await repo.listClasses(user.tenantId, true);
    return activeClasses.map((c) => ({
      classId: c.id,
      subject: c.sessionType,
      scheduleTime: c.cutoffTime,
    }));
  }

  const assignments = await repo.listAssignmentsByTeacher(user.tenantId, user.id, true);
  return assignments.map((a) => ({
    classId: a.classId,
    subject: a.subject,
    scheduleTime: a.scheduleTime,
  }));
}

async function assertTeacherCanAccessClass(user: UserAccount, classId: string): Promise<void> {
  if (user.role === 'admin') return;
  const assigned = await getRepository().isTeacherAssignedToClass(
    user.tenantId,
    user.id,
    classId,
  );
  if (!assigned) {
    throw new AppError(403, 'You are not assigned to this class.', ERROR_CODES.FORBIDDEN);
  }
}

export async function listTeacherClasses(user: UserAccount) {
  const repo = getRepository();
  const tenant = await repo.getTenant(user.tenantId);
  const today = tenant.schoolDate;

  const [assignments, allClasses, activeStudents, todaySessions, todayRecords] =
    await Promise.all([
      getPermittedAssignments(user),
      repo.listClasses(user.tenantId, true),
      repo.listStudents(user.tenantId, { status: 'Active' }),
      repo.listSessions(user.tenantId, { date: today }),
      repo.listRecords(user.tenantId, { date: today }),
    ]);

  const classMap = new Map(allClasses.map((c) => [c.id, c]));

  const classes = assignments
    .map((asg) => {
      const cls = classMap.get(asg.classId);
      if (!cls) return null;
      const roster = activeStudents.filter((s) => s.classId === cls.id);
      const session = todaySessions.find((s) => s.classId === cls.id);
      const recs = todayRecords.filter((r) => r.classId === cls.id);
      return {
        classId: cls.id,
        className: cls.name,
        subject: asg.subject,
        scheduleTime: asg.scheduleTime,
        studentCount: roster.length,
        submitted: session?.status === 'Submitted',
        submittedAt: session?.submittedAt || null,
        counts: {
          present: recs.filter((r) => r.status === 'Present').length,
          late: recs.filter((r) => r.status === 'Late').length,
          absent: recs.filter((r) => r.status === 'Absent').length,
        },
      };
    })
    .filter(Boolean);

  return { date: today, cutoffTime: tenant.cutoffTime, classes };
}

export async function getTeacherRoster(
  user: UserAccount,
  classId: string,
  dateQuery?: string,
) {
  const repo = getRepository();
  if (!classId) {
    throw new AppError(400, 'classId is required.', ERROR_CODES.BAD_REQUEST);
  }

  await assertTeacherCanAccessClass(user, classId);

  const tenant = await repo.getTenant(user.tenantId);
  const date = dateQuery || tenant.schoolDate;
  const cls = await repo.findClassById(user.tenantId, classId);
  if (!cls) {
    throw new AppError(404, 'Class not found.', ERROR_CODES.NOT_FOUND);
  }

  const calendarError = validateAttendanceDate(date);
  const [rosterStudents, existingSession, existingRecords] = await Promise.all([
    repo.listStudents(user.tenantId, { classId, status: 'Active' }),
    repo.findSessionByClassAndDate(user.tenantId, classId, date),
    repo.listRecords(user.tenantId, { classId, date }),
  ]);

  const roster = await Promise.all(
    rosterStudents.map(async (stu) => {
      const stuAllRecs = await repo.listRecords(user.tenantId, { studentId: stu.id });
      const attended = stuAllRecs.filter(
        (r) => r.status === 'Present' || r.status === 'Late',
      ).length;
      const termRate = calculateAttendanceRate(attended, stuAllRecs.length);
      const rec = existingRecords.find((r) => r.studentId === stu.id);
      return {
        studentId: stu.id,
        studentCode: stu.studentCode,
        name: stu.name,
        termRate,
        status: rec?.status || null,
        recordId: rec?.id || null,
      };
    }),
  );

  return {
    classSection: cls,
    date,
    calendarError,
    submitted: existingSession?.status === 'Submitted',
    session: existingSession || null,
    roster,
  };
}

export async function submitTeacherAttendance(
  user: UserAccount,
  input: {
    classId: string;
    date: string;
    idempotencyKey?: string;
    entries: Array<{ studentId: string; status: AttendanceStatus }>;
  },
) {
  const repo = getRepository();
  const { classId, date, idempotencyKey, entries } = input;

  const calendarError = validateAttendanceDate(date);
  if (calendarError) {
    const detailed =
      calendarError.includes('future')
        ? 'Attendance cannot be submitted for a future date under school calendar policy.'
        : 'Attendance cannot be submitted on weekends or school holidays.';
    throw new AppError(400, detailed, ERROR_CODES.BAD_REQUEST);
  }

  if (user.role === 'teacher') {
    const isAssigned = await repo.isTeacherAssignedToClass(user.tenantId, user.id, classId);
    if (!isAssigned) {
      throw new AppError(
        403,
        'You are not authorized to submit attendance for this class.',
        ERROR_CODES.FORBIDDEN,
      );
    }
  }

  const cls = await repo.findClassById(user.tenantId, classId);
  if (!cls) {
    throw new AppError(404, 'Class not found.', ERROR_CODES.NOT_FOUND);
  }

  if (idempotencyKey) {
    const idemSession = await repo.findSessionByIdempotencyKey(user.tenantId, idempotencyKey);
    if (idemSession) {
      const existingRecs = await repo.listRecords(user.tenantId, {
        classId: idemSession.classId,
        date: idemSession.date,
      });
      return { session: idemSession, savedCount: existingRecs.length, idempotent: true as const };
    }
  }

  const existingSession = await repo.findSessionByClassAndDate(user.tenantId, classId, date);
  if (existingSession && existingSession.status === 'Submitted') {
    throw new AppError(
      409,
      `Attendance for ${cls.name} on ${date} has already been submitted. Use Attendance history to submit an audited correction.`,
      ERROR_CODES.CONFLICT,
    );
  }

  const activeStudents = await repo.listStudents(user.tenantId, { classId, status: 'Active' });
  if (activeStudents.length === 0) {
    throw new AppError(
      400,
      'No active students are enrolled in this class.',
      ERROR_CODES.BAD_REQUEST,
    );
  }

  const entryMap = new Map<string, AttendanceStatus>();
  for (const item of entries) {
    entryMap.set(item.studentId, item.status);
  }

  const missingStudents = activeStudents.filter((s) => !entryMap.has(s.id));
  if (missingStudents.length > 0) {
    throw new AppError(
      400,
      `Please mark a status for every student before submitting (${missingStudents.map((s) => s.name).join(', ')}).`,
      ERROR_CODES.VALIDATION_ERROR,
    );
  }

  const now = new Date();
  const submittedAt = formatTime12h(now);
  const sessionId = `sess-${cls.id}-${date}`;
  const session = await repo.createSession({
    id: sessionId,
    tenantId: user.tenantId,
    classId: cls.id,
    className: cls.name,
    date,
    sessionName: cls.sessionType,
    teacherId: user.id,
    teacherName: user.name,
    status: 'Submitted',
    submittedAt,
    version: 1,
    idempotencyKey: idempotencyKey || undefined,
  });

  let presentCount = 0;
  let lateCount = 0;
  let absentCount = 0;

  const newRecords = activeStudents.map((stu) => {
    const status = entryMap.get(stu.id)!;
    if (status === 'Present') presentCount += 1;
    else if (status === 'Late') lateCount += 1;
    else absentCount += 1;

    return {
      id: `rec-${sessionId}-${stu.id}`,
      tenantId: user.tenantId,
      sessionId,
      classId: cls.id,
      className: cls.name,
      date,
      sessionName: cls.sessionType,
      studentId: stu.id,
      studentCode: stu.studentCode,
      studentName: stu.name,
      status,
      recordedById: user.id,
      recordedByName: user.name,
      updatedAt: now.toISOString(),
      correctionCount: 0,
    };
  });

  await repo.createRecords(newRecords);

  await recordAudit({
    tenantId: user.tenantId,
    action: 'ATTENDANCE_SUBMITTED',
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role === 'admin' ? 'Admin' : 'Teacher',
    targetType: 'AttendanceSession',
    targetId: sessionId,
    summary: `${cls.name} (${date}): ${presentCount} Present, ${lateCount} Late, ${absentCount} Absent`,
  });

  // Decoupled outbox notification emission (NFR-REL-02: failure never rolls back attendance)
  try {
    for (const rec of newRecords) {
      if (rec.status === 'Absent') {
        await enqueueAttendanceNotification({
          tenantId: user.tenantId,
          studentId: rec.studentId,
          classId: cls.id,
          date,
          status: rec.status,
          isCorrection: false,
        });
      }
    }
    await processPendingOutboxEvents();
  } catch {
    // Notification pipeline failure never rolls back committed attendance
  }

  return { session, savedCount: activeStudents.length, idempotent: false as const };
}

export async function getTeacherHistory(
  user: UserAccount,
  query: { classId?: string; date?: string },
) {
  const repo = getRepository();
  const assignments = await getPermittedAssignments(user);
  const assignedClassIds = new Set(assignments.map((a) => a.classId));

  const classFilter = query.classId || 'All';
  const dateFilter = query.date || '';

  if (classFilter !== 'All' && !assignedClassIds.has(classFilter)) {
    throw new AppError(
      403,
      'You are not authorized to view history for this class.',
      ERROR_CODES.FORBIDDEN,
    );
  }

  const classIdList = Array.from(assignedClassIds);
  const [rawRecords, allClasses] = await Promise.all([
    classIdList.length > 0
      ? repo.listRecords(user.tenantId, {
          classIds: classFilter !== 'All' ? [classFilter] : classIdList,
          date: dateFilter || undefined,
        })
      : Promise.resolve([]),
    repo.listClasses(user.tenantId, false),
  ]);

  const records = rawRecords.sort((a, b) =>
    a.date === b.date ? a.studentName.localeCompare(b.studentName) : b.date.localeCompare(a.date),
  );
  const classes = allClasses.filter((c) => assignedClassIds.has(c.id));

  return { records, classes };
}

export async function correctTeacherAttendance(
  user: UserAccount,
  recordId: string,
  input: { status: AttendanceStatus; reason: string; expectedUpdatedAt?: string },
) {
  const repo = getRepository();
  const record = await repo.findRecordById(user.tenantId, recordId);
  if (!record) {
    throw new AppError(404, 'Attendance record not found.', ERROR_CODES.NOT_FOUND);
  }

  if (user.role === 'teacher') {
    const isAssigned = await repo.isTeacherAssignedToClass(
      user.tenantId,
      user.id,
      record.classId,
    );
    if (!isAssigned) {
      throw new AppError(
        403,
        'You are not authorized to correct records for this class.',
        ERROR_CODES.FORBIDDEN,
      );
    }
  }

  const prevStatus = record.status;
  const { record: updated, conflict } = await repo.updateRecordWithVersion(
    user.tenantId,
    recordId,
    input.expectedUpdatedAt,
    {
      status: input.status,
      updatedAt: new Date().toISOString(),
      correctionCount: record.correctionCount + 1,
    },
  );

  if (conflict) {
    throw new AppError(
      409,
      'This attendance record was modified by another user. Reload and review before retrying.',
      ERROR_CODES.CONFLICT,
    );
  }

  if (!updated) {
    throw new AppError(404, 'Attendance record not found.', ERROR_CODES.NOT_FOUND);
  }

  const shortClass = formatShortClass(record.className);
  await recordAudit({
    tenantId: user.tenantId,
    action: 'ATTENDANCE_CORRECTED',
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role === 'admin' ? 'Admin' : 'Teacher',
    targetType: 'AttendanceRecord',
    targetId: record.studentCode,
    summary: `${record.studentName} (${shortClass}): ${prevStatus} → ${input.status}`,
    reason: input.reason.trim(),
    before: prevStatus,
    after: input.status,
  });

  if (prevStatus !== input.status) {
    try {
      await enqueueAttendanceNotification({
        tenantId: user.tenantId,
        studentId: record.studentId,
        classId: record.classId,
        date: record.date,
        status: input.status,
        isCorrection: true,
      });
      await processPendingOutboxEvents();
    } catch {
      // Notification failure never rolls back attendance correction
    }
  }

  return { record: updated };
}

export async function getTeacherReports(user: UserAccount, requestedClassId?: string) {
  const repo = getRepository();
  const [tenant, assignments, allClasses] = await Promise.all([
    repo.getTenant(user.tenantId),
    getPermittedAssignments(user),
    repo.listClasses(user.tenantId, true),
  ]);

  const assignedClassIds = new Set(assignments.map((a) => a.classId));
  const classes = allClasses.filter((c) => assignedClassIds.has(c.id));
  const selectedClassId = requestedClassId || classes[0]?.id || '';

  if (selectedClassId && !assignedClassIds.has(selectedClassId)) {
    throw new AppError(
      403,
      'Access denied to unassigned class report.',
      ERROR_CODES.FORBIDDEN,
    );
  }

  const [classStudents, classRecords] = selectedClassId
    ? await Promise.all([
        repo.listStudents(user.tenantId, { classId: selectedClassId, status: 'Active' }),
        repo.listRecords(user.tenantId, { classId: selectedClassId }),
      ])
    : [[], []];

  const rows = classStudents.map((stu) => {
    const recs = classRecords.filter((r) => r.studentId === stu.id);
    const present = recs.filter((r) => r.status === 'Present').length;
    const late = recs.filter((r) => r.status === 'Late').length;
    const absent = recs.filter((r) => r.status === 'Absent').length;
    const total = recs.length;
    const termRate = calculateAttendanceRate(present + late, total);
    return {
      studentId: stu.id,
      studentCode: stu.studentCode,
      studentName: stu.name,
      present,
      late,
      absent,
      total,
      termRate,
    };
  });

  return {
    classes,
    selectedClassId,
    rows,
    threshold: tenant.lowAttendanceThreshold,
  };
}
