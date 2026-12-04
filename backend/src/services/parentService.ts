import type { StudentRecord, UserAccount } from '../types/index.ts';
import { getRepository } from '../config/database.ts';
import { ERROR_CODES } from '../constants/index.ts';
import { AppError } from '../utils/AppError.ts';
import { calculateAttendanceRate } from '../utils/dates.ts';
import { formatShortClass } from '../utils/strings.ts';

async function getActiveLinkedStudents(tenantId: string, parentId: string) {
  const repo = getRepository();
  const activeLinks = await repo.listGuardianLinks(tenantId, {
    guardianId: parentId,
    status: 'Activated',
  });
  const students = await Promise.all(
    activeLinks.map((l) => repo.findStudentById(tenantId, l.studentId)),
  );
  return {
    activeLinks,
    linkedStudents: students.filter((s): s is StudentRecord => Boolean(s)),
  };
}

export async function getParentOverview(
  user: UserAccount,
  query: { studentId?: string; month?: string },
) {
  const repo = getRepository();
  const tenant = await repo.getTenant(user.tenantId);
  const today = tenant.schoolDate;

  const { activeLinks, linkedStudents } = await getActiveLinkedStudents(
    user.tenantId,
    user.id,
  );

  const requestedStudentId = query.studentId || linkedStudents[0]?.id;

  // Strict cross-parent protection (FR-PAR-01)
  if (requestedStudentId && !linkedStudents.some((s) => s.id === requestedStudentId)) {
    throw new AppError(
      403,
      'You do not have access to this student record.',
      ERROR_CODES.FORBIDDEN,
    );
  }

  const selectedStudent = linkedStudents.find((s) => s.id === requestedStudentId) || null;
  const allRecipientNotifications = await repo.listNotificationsForRecipient(
    user.tenantId,
    user.id,
  );
  const activeStudentIdSet = new Set(activeLinks.map((l) => l.studentId));
  const childNotifications = allRecipientNotifications.filter((n) =>
    activeStudentIdSet.has(n.studentId),
  );
  const unreadNotificationsCount = childNotifications.filter((n) => !n.read).length;

  if (!selectedStudent) {
    return {
      date: today,
      cutoffTime: tenant.cutoffTime,
      linkedStudents: [],
      selectedStudent: null,
      summary: null,
      history: [],
      notifications: [],
      unreadNotificationsCount,
    };
  }

  const [rawRecords, todaySess, cls] = await Promise.all([
    repo.listRecords(user.tenantId, { studentId: selectedStudent.id }),
    repo.findSessionByClassAndDate(user.tenantId, selectedStudent.classId, today),
    repo.findClassById(user.tenantId, selectedStudent.classId),
  ]);

  const studentRecords = rawRecords.sort((a, b) => b.date.localeCompare(a.date));
  const todayRec = studentRecords.find((r) => r.date === today) || null;

  const monthFilter = query.month || 'nov-dec';
  const monthRecords = studentRecords.filter((r) => {
    if (monthFilter === 'oct') return r.date.startsWith('2026-10');
    return r.date.startsWith('2026-11') || r.date.startsWith('2026-12');
  });

  const presentDays = monthRecords.filter((r) => r.status === 'Present').length;
  const lateDays = monthRecords.filter((r) => r.status === 'Late').length;
  const absentDays = monthRecords.filter((r) => r.status === 'Absent').length;
  const eligibleDays = monthRecords.length;
  const monthlyRate = calculateAttendanceRate(presentDays + lateDays, eligibleDays);
  const shortClass = formatShortClass(selectedStudent.className);

  return {
    date: today,
    cutoffTime: cls?.cutoffTime || tenant.cutoffTime,
    linkedStudents: linkedStudents.map((s) => ({
      id: s.id,
      name: s.name,
      studentCode: s.studentCode,
      className: s.className,
      shortClass: formatShortClass(s.className),
    })),
    selectedStudent: {
      id: selectedStudent.id,
      name: selectedStudent.name,
      studentCode: selectedStudent.studentCode,
      className: selectedStudent.className,
      shortClass,
    },
    todayStatus: todayRec
      ? {
          status: todayRec.status,
          subtitle: `${todayRec.sessionName} · ${todaySess?.submittedAt || '08:45 AM'}`,
        }
      : {
          status: 'Not yet submitted' as const,
          subtitle: `Grade ${shortClass} · Cutoff ${cls?.cutoffTime || tenant.cutoffTime}`,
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
  };
}

export async function listParentNotifications(user: UserAccount) {
  const repo = getRepository();
  const [activeLinks, allNotifications] = await Promise.all([
    repo.listGuardianLinks(user.tenantId, {
      guardianId: user.id,
      status: 'Activated',
    }),
    repo.listNotificationsForRecipient(user.tenantId, user.id),
  ]);

  const activeStudentIds = new Set(activeLinks.map((l) => l.studentId));
  const notifications = allNotifications.filter((n) => activeStudentIds.has(n.studentId));

  return {
    notifications,
    unreadCount: notifications.filter((n) => !n.read).length,
  };
}

export async function markParentNotificationRead(
  user: UserAccount,
  notificationId: string,
) {
  const updated = await getRepository().markNotificationRead(
    user.tenantId,
    notificationId,
    user.id,
  );
  if (!updated) {
    throw new AppError(404, 'Notification not found.', ERROR_CODES.NOT_FOUND);
  }
  return { notification: updated };
}

export async function markAllParentNotificationsRead(user: UserAccount) {
  await getRepository().markAllNotificationsRead(user.tenantId, user.id);
  return { ok: true };
}
