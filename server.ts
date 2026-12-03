import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import type { AttendanceStatus, AuditEvent, ClassSection, NotificationItem, StudentRecord } from './src/types.ts';
import {
  SESSION_COOKIE_NAME,
  checkLoginRateLimit,
  createSessionToken,
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { getDb, hashPassword, sanitizeUser, saveDb, verifyPassword } from './server/store.ts';

dotenv.config();

const app = express();
app.use(express.json({ limit: '1mb' }));

function recordAudit(event: Omit<AuditEvent, 'id' | 'timestamp'>): void {
  const db = getDb();
  db.auditEvents.unshift({
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    ...event,
  });
}

function formatTime12h(date: Date): string {
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'America/Los_Angeles',
  });
}

function isWeekend(dateStr: string): boolean {
  const d = new Date(`${dateStr}T12:00:00Z`);
  const day = d.getUTCDay();
  return day === 0 || day === 6;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function runAbsenceNotificationOutbox(
  tenantId: string,
  student: StudentRecord,
  classSection: ClassSection,
  date: string,
  status: AttendanceStatus,
  isCorrection: boolean,
): void {
  if (status !== 'Absent' && !isCorrection) return;
  const db = getDb();
  const activeLinks = db.guardianLinks.filter(
    (l) => l.tenantId === tenantId && l.studentId === student.id && l.status === 'Activated',
  );
  for (const link of activeLinks) {
    // Deduplicate identical absence notification for same student + date + type
    const notifType = isCorrection ? 'CORRECTION_UPDATE' : 'ABSENCE_ALERT';
    const existing = db.notifications.find(
      (n) =>
        n.tenantId === tenantId &&
        n.recipientUserId === link.guardianId &&
        n.studentId === student.id &&
        n.date === date &&
        n.type === notifType,
    );
    if (existing && !isCorrection) {
      continue;
    }

    const shortClass = classSection.name.replace('Grade ', '').replace(' — Section ', '');
    const notif: NotificationItem = {
      id: `not-${crypto.randomUUID().slice(0, 8)}`,
      tenantId,
      recipientUserId: link.guardianId,
      studentId: student.id,
      studentName: student.name,
      className: classSection.name,
      date,
      title: isCorrection ? 'Attendance updated' : 'Absence alert',
      message: isCorrection
        ? `${student.name}'s attendance for Grade ${shortClass} ${classSection.sessionType} on ${date} was updated to ${status}.`
        : `${student.name} was marked Absent for Grade ${shortClass} ${classSection.sessionType}.`,
      guidance: isCorrection
        ? 'Review your child’s updated attendance history for confirmation.'
        : 'Contact the school office if this absence was unplanned.',
      type: notifType,
      read: false,
      deliveryStatus: 'Delivered',
      createdAt: new Date().toISOString(),
    };
    db.notifications.unshift(notif);
    db.outboxQueue.push({
      id: `out-${crypto.randomUUID().slice(0, 8)}`,
      eventType: notifType,
      payload: {
        notificationId: notif.id,
        studentId: student.id,
        recipientUserId: link.guardianId,
        date,
      },
      status: 'processed',
      attempts: 1,
      createdAt: new Date().toISOString(),
    });
  }
}

// ---------- AUTH ROUTES ----------

app.post('/api/auth/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkLoginRateLimit(ip)) {
    res.status(429).json({ error: 'Too many login attempts. Please wait a minute and try again.' });
    return;
  }

  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!email || !password) {
    res.status(400).json({ error: 'Email address and password are required.' });
    return;
  }

  const db = getDb();
  const user = db.users.find((u) => u.email.toLowerCase() === email);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    recordAudit({
      tenantId: db.tenant.id,
      action: 'USER_LOGIN_FAILURE',
      actorId: user?.id || 'anonymous',
      actorName: email,
      actorRole: user?.role || 'unknown',
      targetType: 'Session',
      targetId: email,
      summary: `Failed sign-in attempt for ${email}`,
    });
    saveDb();
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (!user.active) {
    res.status(403).json({ error: 'This account has been deactivated. Contact the school administrator.' });
    return;
  }

  const safeUser = sanitizeUser(user);
  const token = createSessionToken(safeUser);

  recordAudit({
    tenantId: user.tenantId,
    action: 'USER_LOGIN_SUCCESS',
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role === 'admin' ? 'Admin' : user.role === 'teacher' ? 'Teacher' : 'Parent',
    targetType: 'Session',
    targetId: user.id,
    summary: `${user.name} signed in to ${user.role} panel`,
  });
  saveDb();

  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 1000 * 60 * 60 * 12,
  });

  res.json({ user: safeUser, token, tenant: db.tenant });
});

app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  if (req.sessionClaims?.jti) {
    db.revokedTokens.push(req.sessionClaims.jti);
    saveDb();
  }
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  res.json({ user: req.authUser, tenant: db.tenant });
});

app.post('/api/auth/reset-request', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.email.toLowerCase() === email && u.active);
  if (user) {
    recordAudit({
      tenantId: db.tenant.id,
      action: 'PASSWORD_RESET_REQUESTED',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      targetType: 'User',
      targetId: user.id,
      summary: `Password reset link issued for ${user.email}`,
    });
    saveDb();
  }
  // Generic privacy-preserving message
  res.json({
    ok: true,
    message: 'If an active account matches this email, a reset link has been sent.',
  });
});

// ---------- ADMIN ROUTES ----------

app.get('/api/admin/dashboard', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const today = db.tenant.schoolDate;

  const activeClasses = db.classes.filter((c) => c.tenantId === tenantId && c.active);
  const activeStudents = db.students.filter((s) => s.tenantId === tenantId && s.status === 'Active');
  const todaySessions = db.sessions.filter((s) => s.tenantId === tenantId && s.date === today && s.status === 'Submitted');
  const todayRecords = db.records.filter((r) => r.tenantId === tenantId && r.date === today);

  const submittedClassIds = new Set(todaySessions.map((s) => s.classId));
  const pendingCount = activeClasses.filter((c) => !submittedClassIds.has(c.id)).length;
  const coveragePct = activeClasses.length > 0 ? Math.round((todaySessions.length / activeClasses.length) * 1000) / 10 : 0;
  const presentToday = todayRecords.filter((r) => r.status === 'Present' || r.status === 'Late').length;

  const linkedStudentIds = new Set(
    db.guardianLinks
      .filter((l) => l.tenantId === tenantId && l.status === 'Activated')
      .map((l) => l.studentId),
  );
  const unlinkedStudentsCount = activeStudents.filter((s) => !linkedStudentIds.has(s.id)).length;

  const classStatuses = activeClasses.map((cls) => {
    const sess = todaySessions.find((s) => s.classId === cls.id);
    const roster = activeStudents.filter((s) => s.classId === cls.id);
    const clsRecords = todayRecords.filter((r) => r.classId === cls.id);
    const presentCount = clsRecords.filter((r) => r.status === 'Present' || r.status === 'Late').length;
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

  res.json({
    date: today,
    cutoffTime: db.tenant.cutoffTime,
    kpis: {
      coveragePct,
      submittedClasses: todaySessions.length,
      totalClasses: activeClasses.length,
      activeStudents: activeStudents.length,
      presentToday,
      pendingRosters: pendingCount,
      unlinkedGuardians: unlinkedStudentsCount,
    },
    classStatuses,
  });
});

app.get('/api/admin/class-roster/:classId', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const classId = req.params.classId;
  const date = String(req.query.date || db.tenant.schoolDate);
  const cls = db.classes.find((c) => c.id === classId && c.tenantId === tenantId);
  if (!cls) {
    res.status(404).json({ error: 'Class not found.' });
    return;
  }
  const roster = db.students.filter((s) => s.tenantId === tenantId && s.classId === classId && s.status === 'Active');
  const session = db.sessions.find((s) => s.tenantId === tenantId && s.classId === classId && s.date === date);
  const recs = db.records.filter((r) => r.tenantId === tenantId && r.classId === classId && r.date === date);
  res.json({ classSection: cls, date, session: session || null, roster, records: recs });
});

app.get('/api/admin/students', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const students = db.students
    .filter((s) => s.tenantId === tenantId)
    .map((s) => {
      const links = db.guardianLinks.filter(
        (l) => l.tenantId === tenantId && l.studentId === s.id && l.status !== 'Revoked',
      );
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
  const classes = db.classes.filter((c) => c.tenantId === tenantId && c.active);
  res.json({ students, classes });
});

app.post('/api/admin/students', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const studentCode = String(req.body?.studentCode || '').trim().toUpperCase();
  const name = String(req.body?.name || '').trim();
  const classId = String(req.body?.classId || '').trim();

  if (!studentCode || !name || !classId) {
    res.status(400).json({ error: 'Student ID, full name, and assigned class are required.' });
    return;
  }

  const duplicate = db.students.find(
    (s) => s.tenantId === tenantId && s.studentCode.toLowerCase() === studentCode.toLowerCase(),
  );
  if (duplicate) {
    res.status(409).json({ error: `Student ID ${studentCode} already exists in School Sync.` });
    return;
  }

  const cls = db.classes.find((c) => c.id === classId && c.tenantId === tenantId);
  if (!cls) {
    res.status(404).json({ error: 'Selected class was not found.' });
    return;
  }

  const student: StudentRecord = {
    id: `stu-${crypto.randomUUID().slice(0, 6)}`,
    tenantId,
    studentCode,
    name,
    classId: cls.id,
    className: cls.name,
    status: 'Active',
    createdAt: new Date().toISOString(),
  };

  db.students.unshift(student);
  recordAudit({
    tenantId,
    action: 'STUDENT_CREATED',
    actorId: req.authUser!.id,
    actorName: req.authUser!.name,
    actorRole: 'Admin',
    targetType: 'Student',
    targetId: student.studentCode,
    summary: `Created student ${student.name} (${student.studentCode}) in ${cls.name}`,
  });
  saveDb();

  res.status(201).json({ student });
});

app.patch('/api/admin/students/:id', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const student = db.students.find((s) => s.id === req.params.id && s.tenantId === tenantId);
  if (!student) {
    res.status(404).json({ error: 'Student record not found.' });
    return;
  }

  const prevStatus = student.status;
  const prevClass = student.className;

  if (req.body?.status === 'Active' || req.body?.status === 'Inactive') {
    student.status = req.body.status;
  }
  if (req.body?.name) {
    student.name = String(req.body.name).trim();
  }
  if (req.body?.classId && req.body.classId !== student.classId) {
    const cls = db.classes.find((c) => c.id === req.body.classId && c.tenantId === tenantId);
    if (!cls) {
      res.status(404).json({ error: 'Selected class not found.' });
      return;
    }
    student.classId = cls.id;
    student.className = cls.name;
    // Historical attendance records intentionally retain their original className attribution (FR-ADM-06)
  }

  recordAudit({
    tenantId,
    action: 'STUDENT_UPDATED',
    actorId: req.authUser!.id,
    actorName: req.authUser!.name,
    actorRole: 'Admin',
    targetType: 'Student',
    targetId: student.studentCode,
    summary: `${student.name} (${student.studentCode}) updated (${prevStatus} → ${student.status}, ${prevClass} → ${student.className})`,
    before: `${prevStatus} · ${prevClass}`,
    after: `${student.status} · ${student.className}`,
  });
  saveDb();
  res.json({ student });
});

app.get('/api/admin/parents', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const links = db.guardianLinks.filter((l) => l.tenantId === tenantId);
  const students = db.students.filter((s) => s.tenantId === tenantId && s.status === 'Active');
  res.json({ links, students });
});

app.post('/api/admin/parents/link', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const guardianName = String(req.body?.guardianName || '').trim();
  const guardianEmail = String(req.body?.guardianEmail || '').trim().toLowerCase();
  const studentId = String(req.body?.studentId || '').trim();
  const relationship = String(req.body?.relationship || 'Guardian').trim();

  if (!guardianName || !guardianEmail || !studentId) {
    res.status(400).json({ error: 'Guardian name, email, and student selection are required.' });
    return;
  }

  const student = db.students.find((s) => s.id === studentId && s.tenantId === tenantId);
  if (!student) {
    res.status(404).json({ error: 'Selected student not found.' });
    return;
  }

  let guardianUser = db.users.find((u) => u.email.toLowerCase() === guardianEmail && u.tenantId === tenantId);
  if (guardianUser && guardianUser.role !== 'parent') {
    res.status(409).json({ error: 'This email belongs to a staff/admin account and cannot be linked as a parent.' });
    return;
  }
  if (!guardianUser) {
    guardianUser = {
      id: `usr-parent-${crypto.randomUUID().slice(0, 6)}`,
      tenantId,
      email: guardianEmail,
      name: guardianName,
      initials: initialsOf(guardianName),
      role: 'parent',
      subtitle: '1 linked student',
      active: true,
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword('schoolsync2026'),
    };
    db.users.push(guardianUser);
  }

  const existingActive = db.guardianLinks.find(
    (l) =>
      l.tenantId === tenantId &&
      l.guardianId === guardianUser!.id &&
      l.studentId === student.id &&
      l.status === 'Activated',
  );
  if (existingActive) {
    res.json({ link: existingActive, idempotent: true });
    return;
  }

  const link = {
    id: `lnk-${crypto.randomUUID().slice(0, 6)}`,
    tenantId,
    guardianId: guardianUser.id,
    guardianName: guardianUser.name,
    guardianEmail: guardianUser.email,
    studentId: student.id,
    studentCode: student.studentCode,
    studentName: student.name,
    className: student.className,
    relationship,
    status: 'Activated' as const,
    verifiedAt: new Date().toISOString(),
  };

  db.guardianLinks.unshift(link);
  const activeCount = db.guardianLinks.filter(
    (l) => l.guardianId === guardianUser!.id && l.status === 'Activated',
  ).length;
  guardianUser.subtitle = `${activeCount} linked student${activeCount === 1 ? '' : 's'}`;

  recordAudit({
    tenantId,
    action: 'GUARDIAN_LINK_CREATED',
    actorId: req.authUser!.id,
    actorName: req.authUser!.name,
    actorRole: 'Admin',
    targetType: 'GuardianLink',
    targetId: link.id,
    summary: `${guardianUser.name} ↔ ${student.name} (${student.className})`,
    reason: 'Administrator verified guardian link',
  });
  saveDb();

  res.status(201).json({ link });
});

app.patch('/api/admin/parents/link/:id', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const link = db.guardianLinks.find((l) => l.id === req.params.id && l.tenantId === tenantId);
  if (!link) {
    res.status(404).json({ error: 'Guardian link not found.' });
    return;
  }
  const action = req.body?.action as 'verify' | 'revoke';
  if (action === 'verify') {
    link.status = 'Activated';
    link.verifiedAt = new Date().toISOString();
    recordAudit({
      tenantId,
      action: 'GUARDIAN_LINK_CREATED',
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: 'Admin',
      targetType: 'GuardianLink',
      targetId: link.id,
      summary: `Verified ${link.guardianName} ↔ ${link.studentName}`,
      reason: 'Guardian identity verified',
    });
  } else if (action === 'revoke') {
    link.status = 'Revoked';
    recordAudit({
      tenantId,
      action: 'GUARDIAN_LINK_REVOKED',
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: 'Admin',
      targetType: 'GuardianLink',
      targetId: link.id,
      summary: `Revoked ${link.guardianName} ↔ ${link.studentName}`,
      reason: String(req.body?.reason || 'Link revoked by administrator'),
    });
  } else {
    res.status(400).json({ error: 'Invalid link action.' });
    return;
  }

  const guardianUser = db.users.find((u) => u.id === link.guardianId);
  if (guardianUser) {
    const activeCount = db.guardianLinks.filter(
      (l) => l.guardianId === guardianUser.id && l.status === 'Activated',
    ).length;
    guardianUser.subtitle = `${activeCount} linked student${activeCount === 1 ? '' : 's'}`;
  }

  saveDb();
  res.json({ link });
});

app.get('/api/admin/teachers', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const teachers = db.users
    .filter((u) => u.tenantId === tenantId && u.role === 'teacher')
    .map((u) => {
      const assigned = db.assignments
        .filter((a) => a.tenantId === tenantId && a.teacherId === u.id && a.active)
        .map((a) => {
          const cls = db.classes.find((c) => c.id === a.classId);
          return {
            assignmentId: a.id,
            classId: a.classId,
            className: cls?.name || a.classId,
            subject: a.subject,
          };
        });
      return {
        ...sanitizeUser(u),
        assignments: assigned,
      };
    });
  const classes = db.classes.filter((c) => c.tenantId === tenantId && c.active);
  res.json({ teachers, classes });
});

app.post('/api/admin/teachers', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const classId = String(req.body?.classId || '').trim();
  const subject = String(req.body?.subject || 'Homeroom').trim();

  if (!name || !email || !classId) {
    res.status(400).json({ error: 'Teacher name, email, and class assignment are required.' });
    return;
  }

  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: `An account with email ${email} already exists.` });
    return;
  }

  const cls = db.classes.find((c) => c.id === classId && c.tenantId === tenantId);
  if (!cls) {
    res.status(404).json({ error: 'Selected class not found.' });
    return;
  }

  const teacher = {
    id: `usr-teacher-${crypto.randomUUID().slice(0, 6)}`,
    tenantId,
    email,
    name,
    initials: initialsOf(name),
    role: 'teacher' as const,
    subtitle: `${subject} · ${cls.name}`,
    active: true,
    createdAt: new Date().toISOString(),
    passwordHash: hashPassword('schoolsync2026'),
  };
  db.users.unshift(teacher);

  db.assignments.push({
    id: `asg-${crypto.randomUUID().slice(0, 6)}`,
    tenantId,
    teacherId: teacher.id,
    classId: cls.id,
    subject,
    isHomeroom: subject.toLowerCase().includes('homeroom'),
    scheduleTime: cls.cutoffTime,
    active: true,
  });

  recordAudit({
    tenantId,
    action: 'TEACHER_PROVISIONED',
    actorId: req.authUser!.id,
    actorName: req.authUser!.name,
    actorRole: 'Admin',
    targetType: 'Teacher',
    targetId: teacher.id,
    summary: `Provisioned ${teacher.name} and assigned to ${cls.name} (${subject})`,
  });
  saveDb();

  res.status(201).json({ teacher: sanitizeUser(teacher) });
});

app.patch('/api/admin/teachers/:id', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const teacher = db.users.find((u) => u.id === req.params.id && u.tenantId === tenantId && u.role === 'teacher');
  if (!teacher) {
    res.status(404).json({ error: 'Teacher account not found.' });
    return;
  }

  if (typeof req.body?.active === 'boolean') {
    teacher.active = req.body.active;
    recordAudit({
      tenantId,
      action: 'ACCOUNT_STATUS_CHANGED',
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: 'Admin',
      targetType: 'Teacher',
      targetId: teacher.id,
      summary: `${teacher.name} account ${teacher.active ? 'activated' : 'deactivated'}`,
      before: String(!teacher.active),
      after: String(teacher.active),
    });
  }

  if (req.body?.assignClassId) {
    const cls = db.classes.find((c) => c.id === req.body.assignClassId && c.tenantId === tenantId);
    if (!cls) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }
    const subject = String(req.body.subject || cls.sessionType).trim();
    const already = db.assignments.find(
      (a) => a.tenantId === tenantId && a.teacherId === teacher.id && a.classId === cls.id && a.active,
    );
    if (!already) {
      db.assignments.push({
        id: `asg-${crypto.randomUUID().slice(0, 6)}`,
        tenantId,
        teacherId: teacher.id,
        classId: cls.id,
        subject,
        isHomeroom: subject.toLowerCase().includes('homeroom'),
        scheduleTime: cls.cutoffTime,
        active: true,
      });
      recordAudit({
        tenantId,
        action: 'TEACHER_ASSIGNED',
        actorId: req.authUser!.id,
        actorName: req.authUser!.name,
        actorRole: 'Admin',
        targetType: 'TeacherAssignment',
        targetId: teacher.id,
        summary: `Assigned ${teacher.name} to ${cls.name} (${subject})`,
      });
    }
  }

  saveDb();
  res.json({ teacher: sanitizeUser(teacher) });
});

app.get('/api/admin/classes', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const classes = db.classes
    .filter((c) => c.tenantId === tenantId)
    .map((c) => ({
      ...c,
      studentCount: db.students.filter((s) => s.tenantId === tenantId && s.classId === c.id && s.status === 'Active')
        .length,
    }));
  const teachers = db.users
    .filter((u) => u.tenantId === tenantId && u.role === 'teacher' && u.active)
    .map(sanitizeUser);
  res.json({ classes, teachers });
});

app.post('/api/admin/classes', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const name = String(req.body?.name || '').trim();
  const homeroomTeacherName = String(req.body?.homeroomTeacherName || '').trim();
  const sessionType = String(req.body?.sessionType || 'Morning Homeroom').trim();
  const cutoffTime = String(req.body?.cutoffTime || '09:30 AM').trim();

  if (!name || !homeroomTeacherName) {
    res.status(400).json({ error: 'Class name and homeroom teacher are required.' });
    return;
  }

  const duplicate = db.classes.find(
    (c) =>
      c.tenantId === tenantId &&
      c.academicYear === db.tenant.academicYear &&
      c.name.toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) {
    res.status(409).json({ error: `Class "${name}" already exists for ${db.tenant.academicYear}.` });
    return;
  }

  const matchedTeacher = db.users.find(
    (u) => u.tenantId === tenantId && u.role === 'teacher' && u.name.toLowerCase() === homeroomTeacherName.toLowerCase(),
  );

  const cls: ClassSection = {
    id: `cls-${crypto.randomUUID().slice(0, 6)}`,
    tenantId,
    name,
    sessionType,
    cutoffTime,
    academicYear: db.tenant.academicYear,
    active: true,
    homeroomTeacherId: matchedTeacher?.id || 'unassigned',
    homeroomTeacherName: matchedTeacher?.name || homeroomTeacherName,
  };
  db.classes.unshift(cls);

  if (matchedTeacher) {
    db.assignments.push({
      id: `asg-${crypto.randomUUID().slice(0, 6)}`,
      tenantId,
      teacherId: matchedTeacher.id,
      classId: cls.id,
      subject: sessionType,
      isHomeroom: true,
      scheduleTime: cutoffTime,
      active: true,
    });
  }

  recordAudit({
    tenantId,
    action: 'CLASS_CREATED',
    actorId: req.authUser!.id,
    actorName: req.authUser!.name,
    actorRole: 'Admin',
    targetType: 'ClassSection',
    targetId: cls.id,
    summary: `Created ${cls.name} (${cls.academicYear}) · ${cls.homeroomTeacherName}`,
  });
  saveDb();
  res.status(201).json({ classSection: { ...cls, studentCount: 0 } });
});

app.patch('/api/admin/classes/:id', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const cls = db.classes.find((c) => c.id === req.params.id && c.tenantId === tenantId);
  if (!cls) {
    res.status(404).json({ error: 'Class not found.' });
    return;
  }
  if (typeof req.body?.active === 'boolean') {
    cls.active = req.body.active;
    recordAudit({
      tenantId,
      action: 'CLASS_STATUS_CHANGED',
      actorId: req.authUser!.id,
      actorName: req.authUser!.name,
      actorRole: 'Admin',
      targetType: 'ClassSection',
      targetId: cls.id,
      summary: `${cls.name} marked ${cls.active ? 'Active' : 'Inactive'}`,
    });
  }
  saveDb();
  res.json({ classSection: cls });
});

app.get('/api/admin/reports', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const classFilter = String(req.query.classId || 'All');
  const range = String(req.query.range || 'nov-dec');

  const classes = db.classes.filter((c) => c.tenantId === tenantId);
  const filteredRecords = db.records.filter((r) => {
    if (r.tenantId !== tenantId) return false;
    if (classFilter !== 'All' && r.classId !== classFilter) return false;
    if (range === 'dec') return r.date.startsWith('2026-12');
    if (range === 'nov') return r.date.startsWith('2026-11');
    return true;
  });

  const classSummaries = classes
    .filter((c) => classFilter === 'All' || c.id === classFilter)
    .map((cls) => {
      const recs = filteredRecords.filter((r) => r.classId === cls.id);
      const present = recs.filter((r) => r.status === 'Present').length;
      const late = recs.filter((r) => r.status === 'Late').length;
      const absent = recs.filter((r) => r.status === 'Absent').length;
      const eligible = recs.length;
      const rate = eligible > 0 ? Math.round(((present + late) / eligible) * 1000) / 10 : 0;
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

  // Identify students below configured threshold (85%)
  const threshold = db.tenant.lowAttendanceThreshold;
  const studentMap = new Map<
    string,
    { studentId: string; studentCode: string; studentName: string; className: string; present: number; late: number; absent: number; eligible: number }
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
      rate: s.eligible > 0 ? Math.round(((s.present + s.late) / s.eligible) * 1000) / 10 : 100,
    }))
    .filter((s) => s.rate < threshold)
    .sort((a, b) => a.rate - b.rate);

  res.json({
    threshold,
    classes: classes.filter((c) => c.active),
    summaries: classSummaries,
    belowThreshold,
    totalRecords: filteredRecords.length,
  });
});

app.post('/api/admin/reports/export', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const format = String(req.body?.format || 'CSV').toUpperCase();
  const scopeLabel = String(req.body?.scopeLabel || 'All classes');
  const rangeLabel = String(req.body?.rangeLabel || 'Nov 1 – Dec 2, 2026');
  const recordCount = Number(req.body?.recordCount || 0);

  recordAudit({
    tenantId,
    action: 'REPORT_EXPORTED',
    actorId: req.authUser!.id,
    actorName: req.authUser!.name,
    actorRole: 'Admin',
    targetType: 'Report',
    targetId: `${format.toLowerCase()}-${Date.now()}`,
    summary: `${scopeLabel} · ${rangeLabel} (${format} · ${recordCount} records)`,
  });
  saveDb();

  res.json({
    ok: true,
    generatedAt: `${db.tenant.schoolDate} ${formatTime12h(new Date())} PST`,
  });
});

app.get('/api/admin/audit', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const events = db.auditEvents.filter((e) => e.tenantId === tenantId);
  res.json({ events });
});

// ---------- TEACHER ROUTES ----------

app.get('/api/teacher/classes', requireAuth, requireRole('teacher', 'admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const user = req.authUser!;
  const today = db.tenant.schoolDate;

  const assignments =
    user.role === 'admin'
      ? db.classes.filter((c) => c.tenantId === tenantId && c.active).map((c) => ({
          classId: c.id,
          subject: c.sessionType,
          scheduleTime: c.cutoffTime,
        }))
      : db.assignments
          .filter((a) => a.tenantId === tenantId && a.teacherId === user.id && a.active)
          .map((a) => ({
            classId: a.classId,
            subject: a.subject,
            scheduleTime: a.scheduleTime,
          }));

  const cards = assignments
    .map((asg) => {
      const cls = db.classes.find((c) => c.id === asg.classId && c.tenantId === tenantId && c.active);
      if (!cls) return null;
      const roster = db.students.filter((s) => s.tenantId === tenantId && s.classId === cls.id && s.status === 'Active');
      const session = db.sessions.find((s) => s.tenantId === tenantId && s.classId === cls.id && s.date === today);
      const recs = db.records.filter((r) => r.tenantId === tenantId && r.classId === cls.id && r.date === today);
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

  res.json({ date: today, cutoffTime: db.tenant.cutoffTime, classes: cards });
});

app.get('/api/teacher/roster', requireAuth, requireRole('teacher', 'admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const user = req.authUser!;
  const classId = String(req.query.classId || '');
  const date = String(req.query.date || db.tenant.schoolDate);

  if (!classId) {
    res.status(400).json({ error: 'classId is required.' });
    return;
  }

  // Server-side assignment check (FR-ATT-01)
  if (user.role === 'teacher') {
    const isAssigned = db.assignments.some(
      (a) => a.tenantId === tenantId && a.teacherId === user.id && a.classId === classId && a.active,
    );
    if (!isAssigned) {
      res.status(403).json({ error: 'You are not assigned to this class.' });
      return;
    }
  }

  const cls = db.classes.find((c) => c.id === classId && c.tenantId === tenantId);
  if (!cls) {
    res.status(404).json({ error: 'Class not found.' });
    return;
  }

  const calendarError =
    date > '2026-12-03'
      ? 'Attendance cannot be submitted for future dates.'
      : isWeekend(date)
        ? 'Selected date is a school weekend/holiday. Select a scheduled school day.'
        : null;

  const rosterStudents = db.students.filter(
    (s) => s.tenantId === tenantId && s.classId === classId && s.status === 'Active',
  );
  const existingSession = db.sessions.find(
    (s) => s.tenantId === tenantId && s.classId === classId && s.date === date,
  );
  const existingRecords = db.records.filter(
    (r) => r.tenantId === tenantId && r.classId === classId && r.date === date,
  );

  const roster = rosterStudents.map((stu) => {
    const stuAllRecs = db.records.filter((r) => r.tenantId === tenantId && r.studentId === stu.id);
    const eligible = stuAllRecs.length;
    const attended = stuAllRecs.filter((r) => r.status === 'Present' || r.status === 'Late').length;
    const termRate = eligible > 0 ? Math.round((attended / eligible) * 1000) / 10 : 100;
    const rec = existingRecords.find((r) => r.studentId === stu.id);
    return {
      studentId: stu.id,
      studentCode: stu.studentCode,
      name: stu.name,
      termRate,
      status: rec?.status || null,
      recordId: rec?.id || null,
    };
  });

  res.json({
    classSection: cls,
    date,
    calendarError,
    submitted: existingSession?.status === 'Submitted',
    session: existingSession || null,
    roster,
  });
});

app.post('/api/teacher/attendance', requireAuth, requireRole('teacher', 'admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const user = req.authUser!;

  const classId = String(req.body?.classId || '');
  const date = String(req.body?.date || '');
  const idempotencyKey = String(req.body?.idempotencyKey || '');
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

  if (!classId || !date) {
    res.status(400).json({ error: 'Class and attendance date are required.' });
    return;
  }

  if (date > '2026-12-03') {
    res.status(400).json({ error: 'Attendance cannot be submitted for a future date under school calendar policy.' });
    return;
  }
  if (isWeekend(date)) {
    res.status(400).json({ error: 'Attendance cannot be submitted on weekends or school holidays.' });
    return;
  }

  if (user.role === 'teacher') {
    const isAssigned = db.assignments.some(
      (a) => a.tenantId === tenantId && a.teacherId === user.id && a.classId === classId && a.active,
    );
    if (!isAssigned) {
      res.status(403).json({ error: 'You are not authorized to submit attendance for this class.' });
      return;
    }
  }

  const cls = db.classes.find((c) => c.id === classId && c.tenantId === tenantId);
  if (!cls) {
    res.status(404).json({ error: 'Class not found.' });
    return;
  }

  // Idempotency check (FR-ATT-05, NFR-REL-01)
  if (idempotencyKey) {
    const idemSession = db.sessions.find(
      (s) => s.tenantId === tenantId && s.idempotencyKey === idempotencyKey,
    );
    if (idemSession) {
      const savedCount = db.records.filter((r) => r.sessionId === idemSession.id).length;
      res.json({ session: idemSession, savedCount, idempotent: true });
      return;
    }
  }

  const existingSession = db.sessions.find(
    (s) => s.tenantId === tenantId && s.classId === classId && s.date === date && s.status === 'Submitted',
  );
  if (existingSession) {
    res.status(409).json({
      error: `Attendance for ${cls.name} on ${date} has already been submitted. Use Attendance history to submit an audited correction.`,
    });
    return;
  }

  const activeStudents = db.students.filter(
    (s) => s.tenantId === tenantId && s.classId === classId && s.status === 'Active',
  );
  if (activeStudents.length === 0) {
    res.status(400).json({ error: 'No active students are enrolled in this class.' });
    return;
  }

  const entryMap = new Map<string, AttendanceStatus>();
  for (const item of entries) {
    if (item && (item.status === 'Present' || item.status === 'Late' || item.status === 'Absent')) {
      entryMap.set(String(item.studentId), item.status);
    }
  }

  const missingStudents = activeStudents.filter((s) => !entryMap.has(s.id));
  if (missingStudents.length > 0) {
    res.status(400).json({
      error: `Please mark a status for every student before submitting (${missingStudents.map((s) => s.name).join(', ')}).`,
    });
    return;
  }

  const now = new Date();
  const submittedAt = formatTime12h(now);
  const sessionId = `sess-${cls.id}-${date}`;
  const session = {
    id: sessionId,
    tenantId,
    classId: cls.id,
    className: cls.name,
    date,
    sessionName: cls.sessionType,
    teacherId: user.id,
    teacherName: user.name,
    status: 'Submitted' as const,
    submittedAt,
    version: 1,
    idempotencyKey: idempotencyKey || undefined,
  };
  db.sessions.push(session);

  let presentCount = 0;
  let lateCount = 0;
  let absentCount = 0;

  for (const stu of activeStudents) {
    const status = entryMap.get(stu.id)!;
    if (status === 'Present') presentCount += 1;
    else if (status === 'Late') lateCount += 1;
    else absentCount += 1;

    db.records.push({
      id: `rec-${sessionId}-${stu.id}`,
      tenantId,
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
    });

    // Decoupled in-app absence notification generation (FR-NOT-01, NFR-REL-02)
    if (status === 'Absent') {
      try {
        runAbsenceNotificationOutbox(tenantId, stu, cls, date, status, false);
      } catch {
        // Notification failure never rolls back attendance save
      }
    }
  }

  recordAudit({
    tenantId,
    action: 'ATTENDANCE_SUBMITTED',
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role === 'admin' ? 'Admin' : 'Teacher',
    targetType: 'AttendanceSession',
    targetId: sessionId,
    summary: `${cls.name} (${date}): ${presentCount} Present, ${lateCount} Late, ${absentCount} Absent`,
  });

  saveDb();
  res.status(201).json({ session, savedCount: activeStudents.length });
});

app.get('/api/teacher/history', requireAuth, requireRole('teacher', 'admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const user = req.authUser!;

  const assignedClassIds =
    user.role === 'admin'
      ? new Set(db.classes.filter((c) => c.tenantId === tenantId).map((c) => c.id))
      : new Set(
          db.assignments
            .filter((a) => a.tenantId === tenantId && a.teacherId === user.id && a.active)
            .map((a) => a.classId),
        );

  const classFilter = String(req.query.classId || 'All');
  const dateFilter = String(req.query.date || '');

  const records = db.records
    .filter((r) => {
      if (r.tenantId !== tenantId) return false;
      if (!assignedClassIds.has(r.classId)) return false;
      if (classFilter !== 'All' && r.classId !== classFilter) return false;
      if (dateFilter && r.date !== dateFilter) return false;
      return true;
    })
    .sort((a, b) => (a.date === b.date ? a.studentName.localeCompare(b.studentName) : b.date.localeCompare(a.date)));

  const classes = db.classes.filter((c) => c.tenantId === tenantId && assignedClassIds.has(c.id));
  res.json({ records, classes });
});

app.patch('/api/teacher/attendance/:recordId', requireAuth, requireRole('teacher', 'admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const user = req.authUser!;
  const record = db.records.find((r) => r.id === req.params.recordId && r.tenantId === tenantId);

  if (!record) {
    res.status(404).json({ error: 'Attendance record not found.' });
    return;
  }

  if (user.role === 'teacher') {
    const isAssigned = db.assignments.some(
      (a) => a.tenantId === tenantId && a.teacherId === user.id && a.classId === record.classId && a.active,
    );
    if (!isAssigned) {
      res.status(403).json({ error: 'You are not authorized to correct records for this class.' });
      return;
    }
  }

  const newStatus = req.body?.status as AttendanceStatus;
  const reason = String(req.body?.reason || '').trim();
  if (newStatus !== 'Present' && newStatus !== 'Late' && newStatus !== 'Absent') {
    res.status(400).json({ error: 'Valid status (Present, Late, or Absent) is required.' });
    return;
  }
  if (reason.length < 3) {
    res.status(400).json({ error: 'A clear reason for the correction is required.' });
    return;
  }

  const prevStatus = record.status;
  record.status = newStatus;
  record.updatedAt = new Date().toISOString();
  record.correctionCount += 1;

  const shortClass = record.className.replace('Grade ', '').replace(' — Section ', '');
  recordAudit({
    tenantId,
    action: 'ATTENDANCE_CORRECTED',
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role === 'admin' ? 'Admin' : 'Teacher',
    targetType: 'AttendanceRecord',
    targetId: record.studentCode,
    summary: `${record.studentName} (${shortClass}): ${prevStatus} → ${newStatus}`,
    reason,
    before: prevStatus,
    after: newStatus,
  });

  const stu = db.students.find((s) => s.id === record.studentId);
  const cls = db.classes.find((c) => c.id === record.classId);
  if (stu && cls && prevStatus !== newStatus) {
    try {
      runAbsenceNotificationOutbox(tenantId, stu, cls, record.date, newStatus, true);
    } catch {
      // ignore notification failure
    }
  }

  saveDb();
  res.json({ record });
});

app.get('/api/teacher/reports', requireAuth, requireRole('teacher', 'admin'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const user = req.authUser!;

  const assignedClassIds =
    user.role === 'admin'
      ? new Set(db.classes.filter((c) => c.tenantId === tenantId).map((c) => c.id))
      : new Set(
          db.assignments
            .filter((a) => a.tenantId === tenantId && a.teacherId === user.id && a.active)
            .map((a) => a.classId),
        );

  const classes = db.classes.filter((c) => c.tenantId === tenantId && assignedClassIds.has(c.id) && c.active);
  const selectedClassId = String(req.query.classId || classes[0]?.id || '');

  if (selectedClassId && !assignedClassIds.has(selectedClassId)) {
    res.status(403).json({ error: 'Access denied to unassigned class report.' });
    return;
  }

  const classStudents = db.students.filter(
    (s) => s.tenantId === tenantId && s.classId === selectedClassId && s.status === 'Active',
  );
  const classRecords = db.records.filter((r) => r.tenantId === tenantId && r.classId === selectedClassId);

  const rows = classStudents.map((stu) => {
    const recs = classRecords.filter((r) => r.studentId === stu.id);
    const present = recs.filter((r) => r.status === 'Present').length;
    const late = recs.filter((r) => r.status === 'Late').length;
    const absent = recs.filter((r) => r.status === 'Absent').length;
    const total = recs.length;
    const termRate = total > 0 ? Math.round(((present + late) / total) * 1000) / 10 : 100;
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

  res.json({ classes, selectedClassId, rows, threshold: db.tenant.lowAttendanceThreshold });
});

// ---------- PARENT ROUTES (Strictly scoped to active guardianLinks) ----------

app.get('/api/parent/overview', requireAuth, requireRole('parent'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const parentId = req.authUser!.id;
  const today = db.tenant.schoolDate;

  const activeLinks = db.guardianLinks.filter(
    (l) => l.tenantId === tenantId && l.guardianId === parentId && l.status === 'Activated',
  );

  const linkedStudents = activeLinks
    .map((l) => db.students.find((s) => s.id === l.studentId && s.tenantId === tenantId))
    .filter((s): s is StudentRecord => Boolean(s));

  const requestedStudentId = req.query.studentId ? String(req.query.studentId) : linkedStudents[0]?.id;

  // Strict cross-parent protection (FR-PAR-01)
  if (requestedStudentId && !linkedStudents.some((s) => s.id === requestedStudentId)) {
    res.status(403).json({ error: 'You do not have access to this student record.' });
    return;
  }

  const selectedStudent = linkedStudents.find((s) => s.id === requestedStudentId) || null;
  const unreadNotificationsCount = db.notifications.filter(
    (n) => n.tenantId === tenantId && n.recipientUserId === parentId && !n.read,
  ).length;

  if (!selectedStudent) {
    res.json({
      date: today,
      cutoffTime: db.tenant.cutoffTime,
      linkedStudents: [],
      selectedStudent: null,
      summary: null,
      history: [],
      notifications: [],
      unreadNotificationsCount,
    });
    return;
  }

  const studentRecords = db.records
    .filter((r) => r.tenantId === tenantId && r.studentId === selectedStudent.id)
    .sort((a, b) => b.date.localeCompare(a.date));

  const todayRec = studentRecords.find((r) => r.date === today) || null;
  const todaySess = db.sessions.find(
    (s) => s.tenantId === tenantId && s.classId === selectedStudent.classId && s.date === today,
  );
  const cls = db.classes.find((c) => c.id === selectedStudent.classId);

  const monthFilter = String(req.query.month || 'nov-dec');
  const monthRecords = studentRecords.filter((r) => {
    if (monthFilter === 'oct') return r.date.startsWith('2026-10');
    return r.date.startsWith('2026-11') || r.date.startsWith('2026-12');
  });

  const presentDays = monthRecords.filter((r) => r.status === 'Present').length;
  const lateDays = monthRecords.filter((r) => r.status === 'Late').length;
  const absentDays = monthRecords.filter((r) => r.status === 'Absent').length;
  const eligibleDays = monthRecords.length;
  const monthlyRate = eligibleDays > 0 ? Math.round(((presentDays + lateDays) / eligibleDays) * 1000) / 10 : 100;

  const childNotifications = db.notifications.filter(
    (n) =>
      n.tenantId === tenantId &&
      n.recipientUserId === parentId &&
      activeLinks.some((l) => l.studentId === n.studentId),
  );

  res.json({
    date: today,
    cutoffTime: cls?.cutoffTime || db.tenant.cutoffTime,
    linkedStudents: linkedStudents.map((s) => ({
      id: s.id,
      name: s.name,
      studentCode: s.studentCode,
      className: s.className,
      shortClass: s.className.replace('Grade ', '').replace(' — Section ', ''),
    })),
    selectedStudent: {
      id: selectedStudent.id,
      name: selectedStudent.name,
      studentCode: selectedStudent.studentCode,
      className: selectedStudent.className,
      shortClass: selectedStudent.className.replace('Grade ', '').replace(' — Section ', ''),
    },
    todayStatus: todayRec
      ? {
          status: todayRec.status,
          subtitle: `${todayRec.sessionName} · ${todaySess?.submittedAt || '08:45 AM'}`,
        }
      : {
          status: 'Not yet submitted' as const,
          subtitle: `Grade ${selectedStudent.className.replace('Grade ', '').replace(' — Section ', '')} · Cutoff ${cls?.cutoffTime || db.tenant.cutoffTime}`,
        },
    summary: {
      monthlyRate,
      attendedDays: presentDays + lateDays,
      eligibleDays,
      lateArrivals: lateDays,
      absences: absentDays,
    },
    history: monthRecords,
    notifications: childNotifications,
    unreadNotificationsCount,
  });
});

app.get('/api/parent/notifications', requireAuth, requireRole('parent'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const parentId = req.authUser!.id;
  const activeStudentIds = new Set(
    db.guardianLinks
      .filter((l) => l.tenantId === tenantId && l.guardianId === parentId && l.status === 'Activated')
      .map((l) => l.studentId),
  );

  const notifications = db.notifications.filter(
    (n) => n.tenantId === tenantId && n.recipientUserId === parentId && activeStudentIds.has(n.studentId),
  );
  res.json({
    notifications,
    unreadCount: notifications.filter((n) => !n.read).length,
  });
});

app.patch('/api/parent/notifications/:id/read', requireAuth, requireRole('parent'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const parentId = req.authUser!.id;
  const notif = db.notifications.find(
    (n) => n.id === req.params.id && n.tenantId === tenantId && n.recipientUserId === parentId,
  );
  if (!notif) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  notif.read = true;
  saveDb();
  res.json({ notification: notif });
});

app.post('/api/parent/notifications/read-all', requireAuth, requireRole('parent'), (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const tenantId = req.authUser!.tenantId;
  const parentId = req.authUser!.id;
  for (const n of db.notifications) {
    if (n.tenantId === tenantId && n.recipientUserId === parentId) {
      n.read = true;
    }
  }
  saveDb();
  res.json({ ok: true });
});

// Health endpoint
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// ---------- VITE / STATIC SERVER SETUP ----------

const DEFAULT_PORT = 3000;
const hasExplicitPort = Boolean(process.env.PORT);
const PORT = Number(process.env.PORT) || DEFAULT_PORT;
const isProd = process.env.NODE_ENV === 'production';

function listenWithFallback(
  server: http.Server,
  initialPort: number,
  allowFallback: boolean,
  maxAttempts = 20,
): Promise<number> {
  return new Promise((resolve, reject) => {
    let attempt = 0;

    const tryListen = (port: number) => {
      const onError = (err: NodeJS.ErrnoException) => {
        server.off('listening', onListening);
        if (err.code === 'EADDRINUSE' && allowFallback && attempt < maxAttempts) {
          attempt += 1;
          const nextPort = port + 1;
          console.warn(`Port ${port} is already in use, trying ${nextPort}...`);
          tryListen(nextPort);
          return;
        }
        reject(err);
      };

      const onListening = () => {
        server.off('error', onError);
        resolve(port);
      };

      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '0.0.0.0');
    };

    tryListen(initialPort);
  });
}

async function startServer() {
  const httpServer = http.createServer(app);

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const boundPort = await listenWithFallback(httpServer, PORT, !hasExplicitPort);
  console.log(`School Sync server running at http://localhost:${boundPort} (0.0.0.0:${boundPort})`);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
