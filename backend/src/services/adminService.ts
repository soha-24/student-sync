import crypto from 'node:crypto';
import type { ClassSection, GuardianLink, StudentRecord } from '../types/index.ts';
import { getRepository } from '../config/database.ts';
import { ERROR_CODES } from '../constants/index.ts';
import { AppError } from '../utils/AppError.ts';
import { hashPassword } from '../utils/crypto.ts';
import { calculateAttendanceRate, formatTime12h } from '../utils/dates.ts';
import { initialsOf } from '../utils/strings.ts';
import { recordAudit } from './auditService.ts';
import { sanitizeUser } from './authService.ts';

interface ActorContext {
  id: string;
  name: string;
  tenantId: string;
}

export async function getAdminDashboard(tenantId: string) {
  const repo = getRepository();
  const tenant = await repo.getTenant(tenantId);
  const today = tenant.schoolDate;

  const [activeClasses, activeStudents, todaySessions, todayRecords, activeLinks] =
    await Promise.all([
      repo.listClasses(tenantId, true),
      repo.listStudents(tenantId, { status: 'Active' }),
      repo.listSessions(tenantId, { date: today, status: 'Submitted' }),
      repo.listRecords(tenantId, { date: today }),
      repo.listGuardianLinks(tenantId, { status: 'Activated' }),
    ]);

  const submittedClassIds = new Set(todaySessions.map((s) => s.classId));
  const pendingRosters = activeClasses.filter((c) => !submittedClassIds.has(c.id)).length;
  const coveragePct =
    activeClasses.length > 0
      ? Math.round((todaySessions.length / activeClasses.length) * 1000) / 10
      : 0;
  const presentToday = todayRecords.filter(
    (r) => r.status === 'Present' || r.status === 'Late',
  ).length;

  const linkedStudentIds = new Set(activeLinks.map((l) => l.studentId));
  const unlinkedGuardians = activeStudents.filter((s) => !linkedStudentIds.has(s.id)).length;

  const classStatuses = activeClasses.map((cls) => {
    const sess = todaySessions.find((s) => s.classId === cls.id);
    const roster = activeStudents.filter((s) => s.classId === cls.id);
    const clsRecords = todayRecords.filter((r) => r.classId === cls.id);
    const presentCount = clsRecords.filter(
      (r) => r.status === 'Present' || r.status === 'Late',
    ).length;
    return {
      classId: cls.id,
      className: cls.name,
      sessionType: cls.sessionType,
      teacherName: cls.homeroomTeacherName,
      submitted: Boolean(sess),
      presentCount,
      totalCount: roster.length,
      submittedAt: sess?.submittedAt || 'Pending',
      cutoffTime: cls.cutoffTime,
    };
  });

  return {
    date: today,
    cutoffTime: tenant.cutoffTime,
    kpis: {
      coveragePct,
      submittedClasses: todaySessions.length,
      totalClasses: activeClasses.length,
      activeStudents: activeStudents.length,
      presentToday,
      pendingRosters,
      unlinkedGuardians,
    },
    classStatuses,
  };
}

export async function getAdminClassRoster(tenantId: string, classId: string, dateQuery?: string) {
  const repo = getRepository();
  const tenant = await repo.getTenant(tenantId);
  const date = dateQuery || tenant.schoolDate;

  const cls = await repo.findClassById(tenantId, classId);
  if (!cls) {
    throw new AppError(404, 'Class not found.', ERROR_CODES.NOT_FOUND);
  }

  const [roster, session, records] = await Promise.all([
    repo.listStudents(tenantId, { classId, status: 'Active' }),
    repo.findSessionByClassAndDate(tenantId, classId, date),
    repo.listRecords(tenantId, { classId, date }),
  ]);

  return { classSection: cls, date, session: session || null, roster, records };
}

export async function listAdminStudents(
  tenantId: string,
  filter?: { search?: string; classId?: string; status?: 'Active' | 'Inactive' },
) {
  const repo = getRepository();
  const [rawStudents, allLinks, classes] = await Promise.all([
    repo.listStudents(tenantId, {
      classId: filter?.classId && filter.classId !== 'All' ? filter.classId : undefined,
      status: filter?.status,
    }),
    repo.listGuardianLinks(tenantId),
    repo.listClasses(tenantId, true),
  ]);

  const searchLower = filter?.search?.trim().toLowerCase() || '';
  const filtered = searchLower
    ? rawStudents.filter(
        (s) =>
          s.name.toLowerCase().includes(searchLower) ||
          s.studentCode.toLowerCase().includes(searchLower),
      )
    : rawStudents;

  const students = filtered.map((s) => {
    const links = allLinks.filter((l) => l.studentId === s.id && l.status !== 'Revoked');
    const activated = links.filter((l) => l.status === 'Activated');
    return {
      ...s,
      guardianDisplay:
        activated.length > 0
          ? activated.map((l) => l.guardianName).join(', ')
          : links.length > 0
            ? `Pending (${links[0].guardianName})`
            : null,
    };
  });

  return { students, classes };
}

export async function createAdminStudent(
  actor: ActorContext,
  input: { studentCode: string; name: string; classId: string },
) {
  const repo = getRepository();
  const studentCode = input.studentCode.trim().toUpperCase();
  const name = input.name.trim();
  const classId = input.classId.trim();

  const duplicate = await repo.findStudentByCode(actor.tenantId, studentCode);
  if (duplicate) {
    throw new AppError(
      409,
      `Student ID ${studentCode} already exists in School Sync.`,
      ERROR_CODES.CONFLICT,
    );
  }

  const cls = await repo.findClassById(actor.tenantId, classId);
  if (!cls) {
    throw new AppError(404, 'Selected class was not found.', ERROR_CODES.NOT_FOUND);
  }

  const student: StudentRecord = {
    id: `stu-${crypto.randomUUID().slice(0, 6)}`,
    tenantId: actor.tenantId,
    studentCode,
    name,
    classId: cls.id,
    className: cls.name,
    status: 'Active',
    createdAt: new Date().toISOString(),
  };

  await repo.createStudent(student);
  await recordAudit({
    tenantId: actor.tenantId,
    action: 'STUDENT_CREATED',
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'Admin',
    targetType: 'Student',
    targetId: student.studentCode,
    summary: `Created student ${student.name} (${student.studentCode}) in ${cls.name}`,
  });

  return { student };
}

export async function updateAdminStudent(
  actor: ActorContext,
  studentId: string,
  input: { status?: 'Active' | 'Inactive'; name?: string; classId?: string },
) {
  const repo = getRepository();
  const existing = await repo.findStudentById(actor.tenantId, studentId);
  if (!existing) {
    throw new AppError(404, 'Student record not found.', ERROR_CODES.NOT_FOUND);
  }

  const prevStatus = existing.status;
  const prevClass = existing.className;
  const patch: Partial<StudentRecord> = {};

  if (input.status === 'Active' || input.status === 'Inactive') {
    patch.status = input.status;
  }
  if (input.name) {
    patch.name = input.name.trim();
  }
  if (input.classId && input.classId !== existing.classId) {
    const cls = await repo.findClassById(actor.tenantId, input.classId);
    if (!cls) {
      throw new AppError(404, 'Selected class not found.', ERROR_CODES.NOT_FOUND);
    }
    patch.classId = cls.id;
    patch.className = cls.name;
    // Historical attendance records intentionally retain their original className attribution (FR-ADM-06)
  }

  const updated = (await repo.updateStudent(actor.tenantId, studentId, patch)) ?? {
    ...existing,
    ...patch,
  };

  await recordAudit({
    tenantId: actor.tenantId,
    action: 'STUDENT_UPDATED',
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'Admin',
    targetType: 'Student',
    targetId: updated.studentCode,
    summary: `${updated.name} (${updated.studentCode}) updated (${prevStatus} → ${updated.status}, ${prevClass} → ${updated.className})`,
    before: `${prevStatus} · ${prevClass}`,
    after: `${updated.status} · ${updated.className}`,
  });

  return { student: updated };
}

export async function listAdminParents(tenantId: string) {
  const repo = getRepository();
  const [links, students] = await Promise.all([
    repo.listGuardianLinks(tenantId),
    repo.listStudents(tenantId, { status: 'Active' }),
  ]);
  return { links, students };
}

export async function linkAdminParent(
  actor: ActorContext,
  input: {
    guardianName: string;
    guardianEmail: string;
    studentId: string;
    relationship?: string;
  },
) {
  const repo = getRepository();
  const guardianName = input.guardianName.trim();
  const guardianEmail = input.guardianEmail.trim().toLowerCase();
  const studentId = input.studentId.trim();
  const relationship = (input.relationship || 'Guardian').trim();

  const student = await repo.findStudentById(actor.tenantId, studentId);
  if (!student) {
    throw new AppError(404, 'Selected student not found.', ERROR_CODES.NOT_FOUND);
  }

  let guardianUser = await repo.findUserByEmail(actor.tenantId, guardianEmail);
  if (guardianUser && guardianUser.role !== 'parent') {
    throw new AppError(
      409,
      'This email belongs to a staff/admin account and cannot be linked as a parent.',
      ERROR_CODES.CONFLICT,
    );
  }

  if (!guardianUser) {
    guardianUser = await repo.createUser({
      id: `usr-parent-${crypto.randomUUID().slice(0, 6)}`,
      tenantId: actor.tenantId,
      email: guardianEmail,
      name: guardianName,
      initials: initialsOf(guardianName),
      role: 'parent',
      subtitle: '1 linked student',
      active: true,
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword('schoolsync2026'),
    });
  }

  const existingActive = await repo.findActiveGuardianLink(
    actor.tenantId,
    guardianUser.id,
    student.id,
  );
  if (existingActive) {
    return { link: existingActive, idempotent: true as const };
  }

  const link: GuardianLink = {
    id: `lnk-${crypto.randomUUID().slice(0, 6)}`,
    tenantId: actor.tenantId,
    guardianId: guardianUser.id,
    guardianName: guardianUser.name,
    guardianEmail: guardianUser.email,
    studentId: student.id,
    studentCode: student.studentCode,
    studentName: student.name,
    className: student.className,
    relationship,
    status: 'Activated',
    verifiedAt: new Date().toISOString(),
  };

  await repo.createGuardianLink(link);

  const activeLinks = await repo.listGuardianLinks(actor.tenantId, {
    guardianId: guardianUser.id,
    status: 'Activated',
  });
  await repo.updateUser(actor.tenantId, guardianUser.id, {
    subtitle: `${activeLinks.length} linked student${activeLinks.length === 1 ? '' : 's'}`,
  });

  await recordAudit({
    tenantId: actor.tenantId,
    action: 'GUARDIAN_LINK_CREATED',
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'Admin',
    targetType: 'GuardianLink',
    targetId: link.id,
    summary: `${guardianUser.name} ↔ ${student.name} (${student.className})`,
    reason: 'Administrator verified guardian link',
  });

  return { link, idempotent: false as const };
}

export async function updateAdminParentLink(
  actor: ActorContext,
  linkId: string,
  input: { action: 'verify' | 'revoke'; reason?: string },
) {
  const repo = getRepository();
  const link = await repo.findGuardianLinkById(actor.tenantId, linkId);
  if (!link) {
    throw new AppError(404, 'Guardian link not found.', ERROR_CODES.NOT_FOUND);
  }

  let updated: GuardianLink;
  if (input.action === 'verify') {
    const verifiedAt = new Date().toISOString();
    updated = (await repo.updateGuardianLink(actor.tenantId, linkId, {
      status: 'Activated',
      verifiedAt,
    }))!;
    await recordAudit({
      tenantId: actor.tenantId,
      action: 'GUARDIAN_LINK_CREATED',
      actorId: actor.id,
      actorName: actor.name,
      actorRole: 'Admin',
      targetType: 'GuardianLink',
      targetId: link.id,
      summary: `Verified ${link.guardianName} ↔ ${link.studentName}`,
      reason: 'Guardian identity verified',
    });
  } else {
    updated = (await repo.updateGuardianLink(actor.tenantId, linkId, {
      status: 'Revoked',
    }))!;
    await recordAudit({
      tenantId: actor.tenantId,
      action: 'GUARDIAN_LINK_REVOKED',
      actorId: actor.id,
      actorName: actor.name,
      actorRole: 'Admin',
      targetType: 'GuardianLink',
      targetId: link.id,
      summary: `Revoked ${link.guardianName} ↔ ${link.studentName}`,
      reason: (input.reason || 'Link revoked by administrator').trim(),
    });
  }

  const activeLinks = await repo.listGuardianLinks(actor.tenantId, {
    guardianId: link.guardianId,
    status: 'Activated',
  });
  await repo.updateUser(actor.tenantId, link.guardianId, {
    subtitle: `${activeLinks.length} linked student${activeLinks.length === 1 ? '' : 's'}`,
  });

  return { link: updated };
}

export async function listAdminTeachers(tenantId: string) {
  const repo = getRepository();
  const [teacherUsers, classes] = await Promise.all([
    repo.listUsersByRole(tenantId, 'teacher'),
    repo.listClasses(tenantId, false),
  ]);

  const classMap = new Map(classes.map((c) => [c.id, c]));
  const teachers = await Promise.all(
    teacherUsers.map(async (u) => {
      const asgs = await repo.listAssignmentsByTeacher(tenantId, u.id, true);
      return {
        ...sanitizeUser(u),
        assignments: asgs.map((a) => ({
          assignmentId: a.id,
          classId: a.classId,
          className: classMap.get(a.classId)?.name || a.classId,
          subject: a.subject,
        })),
      };
    }),
  );

  return { teachers, classes: classes.filter((c) => c.active) };
}

export async function createAdminTeacher(
  actor: ActorContext,
  input: { name: string; email: string; classId: string; subject?: string },
) {
  const repo = getRepository();
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const classId = input.classId.trim();
  const subject = (input.subject || 'Homeroom').trim();

  const existing = await repo.findUserByEmailGlobal(email);
  if (existing) {
    throw new AppError(
      409,
      `An account with email ${email} already exists.`,
      ERROR_CODES.CONFLICT,
    );
  }

  const cls = await repo.findClassById(actor.tenantId, classId);
  if (!cls) {
    throw new AppError(404, 'Selected class not found.', ERROR_CODES.NOT_FOUND);
  }

  const teacher = await repo.createUser({
    id: `usr-teacher-${crypto.randomUUID().slice(0, 6)}`,
    tenantId: actor.tenantId,
    email,
    name,
    initials: initialsOf(name),
    role: 'teacher',
    subtitle: `${subject} · ${cls.name}`,
    active: true,
    createdAt: new Date().toISOString(),
    passwordHash: hashPassword('schoolsync2026'),
  });

  await repo.createAssignment({
    id: `asg-${crypto.randomUUID().slice(0, 6)}`,
    tenantId: actor.tenantId,
    teacherId: teacher.id,
    classId: cls.id,
    subject,
    isHomeroom: subject.toLowerCase().includes('homeroom'),
    scheduleTime: cls.cutoffTime,
    active: true,
  });

  await recordAudit({
    tenantId: actor.tenantId,
    action: 'TEACHER_PROVISIONED',
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'Admin',
    targetType: 'Teacher',
    targetId: teacher.id,
    summary: `Provisioned ${teacher.name} and assigned to ${cls.name} (${subject})`,
  });

  return { teacher: sanitizeUser(teacher) };
}

export async function updateAdminTeacher(
  actor: ActorContext,
  teacherId: string,
  input: { active?: boolean; assignClassId?: string; subject?: string },
) {
  const repo = getRepository();
  const existing = await repo.findUserById(actor.tenantId, teacherId);
  if (!existing || existing.role !== 'teacher') {
    throw new AppError(404, 'Teacher account not found.', ERROR_CODES.NOT_FOUND);
  }

  let updated = existing;
  if (typeof input.active === 'boolean') {
    updated = (await repo.updateUser(actor.tenantId, teacherId, { active: input.active }))!;
    await recordAudit({
      tenantId: actor.tenantId,
      action: 'ACCOUNT_STATUS_CHANGED',
      actorId: actor.id,
      actorName: actor.name,
      actorRole: 'Admin',
      targetType: 'Teacher',
      targetId: updated.id,
      summary: `${updated.name} account ${updated.active ? 'activated' : 'deactivated'}`,
      before: String(!updated.active),
      after: String(updated.active),
    });
  }

  if (input.assignClassId) {
    const cls = await repo.findClassById(actor.tenantId, input.assignClassId);
    if (!cls) {
      throw new AppError(404, 'Class not found.', ERROR_CODES.NOT_FOUND);
    }
    const subject = (input.subject || cls.sessionType).trim();
    const already = await repo.isTeacherAssignedToClass(actor.tenantId, updated.id, cls.id);
    if (!already) {
      await repo.createAssignment({
        id: `asg-${crypto.randomUUID().slice(0, 6)}`,
        tenantId: actor.tenantId,
        teacherId: updated.id,
        classId: cls.id,
        subject,
        isHomeroom: subject.toLowerCase().includes('homeroom'),
        scheduleTime: cls.cutoffTime,
        active: true,
      });
      await recordAudit({
        tenantId: actor.tenantId,
        action: 'TEACHER_ASSIGNED',
        actorId: actor.id,
        actorName: actor.name,
        actorRole: 'Admin',
        targetType: 'TeacherAssignment',
        targetId: updated.id,
        summary: `Assigned ${updated.name} to ${cls.name} (${subject})`,
      });
    }
  }

  return { teacher: sanitizeUser(updated) };
}

export async function listAdminClasses(tenantId: string) {
  const repo = getRepository();
  const [classes, activeStudents, teacherUsers] = await Promise.all([
    repo.listClasses(tenantId, false),
    repo.listStudents(tenantId, { status: 'Active' }),
    repo.listUsersByRole(tenantId, 'teacher'),
  ]);

  const classCards = classes.map((c) => ({
    ...c,
    studentCount: activeStudents.filter((s) => s.classId === c.id).length,
  }));

  const teachers = teacherUsers.filter((u) => u.active).map(sanitizeUser);
  return { classes: classCards, teachers };
}

export async function createAdminClass(
  actor: ActorContext,
  input: {
    name: string;
    homeroomTeacherName: string;
    sessionType?: string;
    cutoffTime?: string;
  },
) {
  const repo = getRepository();
  const tenant = await repo.getTenant(actor.tenantId);
  const name = input.name.trim();
  const homeroomTeacherName = input.homeroomTeacherName.trim();
  const sessionType = (input.sessionType || 'Morning Homeroom').trim();
  const cutoffTime = (input.cutoffTime || '09:30 AM').trim();

  const duplicate = await repo.findClassByNameAndYear(
    actor.tenantId,
    name,
    tenant.academicYear,
  );
  if (duplicate) {
    throw new AppError(
      409,
      `Class "${name}" already exists for ${tenant.academicYear}.`,
      ERROR_CODES.CONFLICT,
    );
  }

  const matchedTeacher = await repo.findUserByNameAndRole(
    actor.tenantId,
    homeroomTeacherName,
    'teacher',
  );

  const cls: ClassSection = {
    id: `cls-${crypto.randomUUID().slice(0, 6)}`,
    tenantId: actor.tenantId,
    name,
    sessionType,
    cutoffTime,
    academicYear: tenant.academicYear,
    active: true,
    homeroomTeacherId: matchedTeacher?.id || 'unassigned',
    homeroomTeacherName: matchedTeacher?.name || homeroomTeacherName,
  };

  await repo.createClass(cls);

  if (matchedTeacher) {
    await repo.createAssignment({
      id: `asg-${crypto.randomUUID().slice(0, 6)}`,
      tenantId: actor.tenantId,
      teacherId: matchedTeacher.id,
      classId: cls.id,
      subject: sessionType,
      isHomeroom: true,
      scheduleTime: cutoffTime,
      active: true,
    });
  }

  await recordAudit({
    tenantId: actor.tenantId,
    action: 'CLASS_CREATED',
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'Admin',
    targetType: 'ClassSection',
    targetId: cls.id,
    summary: `Created ${cls.name} (${cls.academicYear}) · ${cls.homeroomTeacherName}`,
  });

  return { classSection: { ...cls, studentCount: 0 } };
}

export async function updateAdminClass(
  actor: ActorContext,
  classId: string,
  input: { active?: boolean },
) {
  const repo = getRepository();
  const cls = await repo.findClassById(actor.tenantId, classId);
  if (!cls) {
    throw new AppError(404, 'Class not found.', ERROR_CODES.NOT_FOUND);
  }

  let updated = cls;
  if (typeof input.active === 'boolean') {
    updated = (await repo.updateClass(actor.tenantId, classId, { active: input.active }))!;
    await recordAudit({
      tenantId: actor.tenantId,
      action: 'CLASS_STATUS_CHANGED',
      actorId: actor.id,
      actorName: actor.name,
      actorRole: 'Admin',
      targetType: 'ClassSection',
      targetId: updated.id,
      summary: `${updated.name} marked ${updated.active ? 'Active' : 'Inactive'}`,
    });
  }

  return { classSection: updated };
}

export async function getAdminReports(
  tenantId: string,
  query: { classId?: string; range?: string },
) {
  const repo = getRepository();
  const classFilter = query.classId || 'All';
  const range = query.range || 'nov-dec';

  const [tenant, classes, allRecords] = await Promise.all([
    repo.getTenant(tenantId),
    repo.listClasses(tenantId, false),
    repo.listRecords(
      tenantId,
      classFilter !== 'All' ? { classId: classFilter } : undefined,
    ),
  ]);

  const filteredRecords = allRecords.filter((r) => {
    if (range === 'dec') return r.date.startsWith('2026-12');
    if (range === 'nov') return r.date.startsWith('2026-11');
    return true;
  });

  const summaries = classes
    .filter((c) => classFilter === 'All' || c.id === classFilter)
    .map((cls) => {
      const recs = filteredRecords.filter((r) => r.classId === cls.id);
      const present = recs.filter((r) => r.status === 'Present').length;
      const late = recs.filter((r) => r.status === 'Late').length;
      const absent = recs.filter((r) => r.status === 'Absent').length;
      const eligible = recs.length;
      const rate = eligible > 0 ? calculateAttendanceRate(present + late, eligible) : 0;
      return {
        classId: cls.id,
        className: cls.name,
        eligible,
        present,
        late,
        absent,
        rate,
      };
    })
    .filter((s) => s.eligible > 0 || classFilter !== 'All');

  const threshold = tenant.lowAttendanceThreshold;
  const studentMap = new Map<
    string,
    {
      studentId: string;
      studentCode: string;
      studentName: string;
      className: string;
      present: number;
      late: number;
      absent: number;
      eligible: number;
    }
  >();

  for (const r of filteredRecords) {
    const entry = studentMap.get(r.studentId) || {
      studentId: r.studentId,
      studentCode: r.studentCode,
      studentName: r.studentName,
      className: r.className,
      present: 0,
      late: 0,
      absent: 0,
      eligible: 0,
    };
    entry.eligible += 1;
    if (r.status === 'Present') entry.present += 1;
    else if (r.status === 'Late') entry.late += 1;
    else entry.absent += 1;
    studentMap.set(r.studentId, entry);
  }

  const belowThreshold = Array.from(studentMap.values())
    .map((s) => ({
      ...s,
      rate: calculateAttendanceRate(s.present + s.late, s.eligible),
    }))
    .filter((s) => s.rate < threshold)
    .sort((a, b) => a.rate - b.rate);

  return {
    threshold,
    classes: classes.filter((c) => c.active),
    summaries,
    belowThreshold,
    totalRecords: filteredRecords.length,
  };
}

export async function exportAdminReport(
  actor: ActorContext,
  input: { format?: string; scopeLabel?: string; rangeLabel?: string; recordCount?: number },
) {
  const repo = getRepository();
  const tenant = await repo.getTenant(actor.tenantId);
  const format = (input.format || 'CSV').toUpperCase();
  const scopeLabel = input.scopeLabel || 'All classes';
  const rangeLabel = input.rangeLabel || 'Nov 1 – Dec 2, 2026';
  const recordCount = Number(input.recordCount || 0);

  await recordAudit({
    tenantId: actor.tenantId,
    action: 'REPORT_EXPORTED',
    actorId: actor.id,
    actorName: actor.name,
    actorRole: 'Admin',
    targetType: 'Report',
    targetId: `${format.toLowerCase()}-${Date.now()}`,
    summary: `${scopeLabel} · ${rangeLabel} (${format} · ${recordCount} records)`,
  });

  return {
    ok: true,
    generatedAt: `${tenant.schoolDate} ${formatTime12h(new Date())} PST`,
  };
}
