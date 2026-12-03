import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  AuditEvent,
  ClassSection,
  GuardianLink,
  NotificationItem,
  StudentRecord,
  TeacherAssignment,
  UserAccount,
} from '../src/types.ts';

export interface StoredUser extends UserAccount {
  passwordHash: string;
}

export interface DatabaseState {
  tenant: {
    id: string;
    name: string;
    academicYear: string;
    timezone: string;
    cutoffTime: string;
    schoolDate: string;
    lowAttendanceThreshold: number;
  };
  users: StoredUser[];
  classes: ClassSection[];
  assignments: TeacherAssignment[];
  students: StudentRecord[];
  guardianLinks: GuardianLink[];
  sessions: AttendanceSession[];
  records: AttendanceRecord[];
  notifications: NotificationItem[];
  auditEvents: AuditEvent[];
  outboxQueue: Array<{
    id: string;
    eventType: string;
    payload: Record<string, string>;
    status: 'processed' | 'failed';
    attempts: number;
    createdAt: string;
  }>;
  revokedTokens: string[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'school-sync-db.json');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function createSeedDatabase(): DatabaseState {
  const defaultHash = hashPassword('schoolsync2026');
  const tenantId = 'schoolsync';

  const users: StoredUser[] = [
    {
      id: 'usr-admin-1',
      tenantId,
      email: 'p.kapoor@schoolsync.edu',
      name: 'Priya Kapoor',
      initials: 'PK',
      role: 'admin',
      subtitle: 'Administrator',
      active: true,
      createdAt: '2026-08-15T08:00:00Z',
      passwordHash: defaultHash,
    },
    {
      id: 'usr-teacher-1',
      tenantId,
      email: 'm.vance@schoolsync.edu',
      name: 'Marcus Vance',
      initials: 'MV',
      role: 'teacher',
      subtitle: 'Homeroom · Grade 8A',
      active: true,
      createdAt: '2026-08-16T08:00:00Z',
      passwordHash: defaultHash,
    },
    {
      id: 'usr-teacher-2',
      tenantId,
      email: 'd.okafor@schoolsync.edu',
      name: 'David Okafor',
      initials: 'DO',
      role: 'teacher',
      subtitle: 'Homeroom · Grade 6B',
      active: true,
      createdAt: '2026-08-16T08:00:00Z',
      passwordHash: defaultHash,
    },
    {
      id: 'usr-teacher-3',
      tenantId,
      email: 'h.morales@schoolsync.edu',
      name: 'Hannah Morales',
      initials: 'HM',
      role: 'teacher',
      subtitle: 'Homeroom · Grade 7B',
      active: true,
      createdAt: '2026-08-16T08:00:00Z',
      passwordHash: defaultHash,
    },
    {
      id: 'usr-teacher-4',
      tenantId,
      email: 'c.bennett@schoolsync.edu',
      name: 'Claire Bennett',
      initials: 'CB',
      role: 'teacher',
      subtitle: 'Homeroom · Grade 5A',
      active: true,
      createdAt: '2026-08-16T08:00:00Z',
      passwordHash: defaultHash,
    },
    {
      id: 'usr-parent-1',
      tenantId,
      email: 'j.lin@schoolsync-family.org',
      name: 'Jennifer Lin',
      initials: 'JL',
      role: 'parent',
      subtitle: '2 linked students',
      active: true,
      createdAt: '2026-08-20T09:00:00Z',
      passwordHash: defaultHash,
    },
    {
      id: 'usr-parent-2',
      tenantId,
      email: 'm.sharma@schoolsync-family.org',
      name: 'Meera Sharma',
      initials: 'MS',
      role: 'parent',
      subtitle: '1 linked student',
      active: true,
      createdAt: '2026-08-20T09:00:00Z',
      passwordHash: defaultHash,
    },
    {
      id: 'usr-parent-3',
      tenantId,
      email: 't.hassan@schoolsync-family.org',
      name: 'Tariq Hassan',
      initials: 'TH',
      role: 'parent',
      subtitle: 'Pending verification',
      active: true,
      createdAt: '2026-11-28T10:00:00Z',
      passwordHash: defaultHash,
    },
  ];

  const classes: ClassSection[] = [
    {
      id: 'cls-8a',
      tenantId,
      name: 'Grade 8 — Section A',
      sessionType: 'Morning Homeroom',
      cutoffTime: '09:30 AM',
      academicYear: '2026–2027',
      active: true,
      homeroomTeacherId: 'usr-teacher-1',
      homeroomTeacherName: 'Marcus Vance',
    },
    {
      id: 'cls-8b',
      tenantId,
      name: 'Grade 8 — Section B',
      sessionType: 'Mathematics',
      cutoffTime: '10:15 AM',
      academicYear: '2026–2027',
      active: true,
      homeroomTeacherId: 'usr-teacher-1',
      homeroomTeacherName: 'Marcus Vance',
    },
    {
      id: 'cls-7a',
      tenantId,
      name: 'Grade 7 — Section A',
      sessionType: 'Mathematics',
      cutoffTime: '01:00 PM',
      academicYear: '2026–2027',
      active: true,
      homeroomTeacherId: 'usr-teacher-1',
      homeroomTeacherName: 'Marcus Vance',
    },
    {
      id: 'cls-7b',
      tenantId,
      name: 'Grade 7 — Section B',
      sessionType: 'Morning Homeroom',
      cutoffTime: '09:30 AM',
      academicYear: '2026–2027',
      active: true,
      homeroomTeacherId: 'usr-teacher-3',
      homeroomTeacherName: 'Hannah Morales',
    },
    {
      id: 'cls-6b',
      tenantId,
      name: 'Grade 6 — Section B',
      sessionType: 'Morning Homeroom',
      cutoffTime: '09:30 AM',
      academicYear: '2026–2027',
      active: true,
      homeroomTeacherId: 'usr-teacher-2',
      homeroomTeacherName: 'David Okafor',
    },
    {
      id: 'cls-5a',
      tenantId,
      name: 'Grade 5 — Section A',
      sessionType: 'Morning Homeroom',
      cutoffTime: '09:30 AM',
      academicYear: '2026–2027',
      active: true,
      homeroomTeacherId: 'usr-teacher-4',
      homeroomTeacherName: 'Claire Bennett',
    },
    {
      id: 'cls-3a',
      tenantId,
      name: 'Grade 3 — Section A',
      sessionType: 'Morning Homeroom',
      cutoffTime: '09:30 AM',
      academicYear: '2026–2027',
      active: true,
      homeroomTeacherId: 'usr-teacher-4',
      homeroomTeacherName: 'Claire Bennett',
    },
  ];

  const assignments: TeacherAssignment[] = [
    {
      id: 'asg-1',
      tenantId,
      teacherId: 'usr-teacher-1',
      classId: 'cls-8a',
      subject: 'Morning Homeroom',
      isHomeroom: true,
      scheduleTime: '08:30 AM',
      active: true,
    },
    {
      id: 'asg-2',
      tenantId,
      teacherId: 'usr-teacher-1',
      classId: 'cls-8b',
      subject: 'Mathematics',
      isHomeroom: false,
      scheduleTime: '10:15 AM',
      active: true,
    },
    {
      id: 'asg-3',
      tenantId,
      teacherId: 'usr-teacher-1',
      classId: 'cls-7a',
      subject: 'Mathematics',
      isHomeroom: false,
      scheduleTime: '01:00 PM',
      active: true,
    },
    {
      id: 'asg-4',
      tenantId,
      teacherId: 'usr-teacher-2',
      classId: 'cls-6b',
      subject: 'Morning Homeroom',
      isHomeroom: true,
      scheduleTime: '08:30 AM',
      active: true,
    },
    {
      id: 'asg-5',
      tenantId,
      teacherId: 'usr-teacher-3',
      classId: 'cls-7b',
      subject: 'Morning Homeroom',
      isHomeroom: true,
      scheduleTime: '08:30 AM',
      active: true,
    },
    {
      id: 'asg-6',
      tenantId,
      teacherId: 'usr-teacher-4',
      classId: 'cls-5a',
      subject: 'Morning Homeroom',
      isHomeroom: true,
      scheduleTime: '08:30 AM',
      active: true,
    },
    {
      id: 'asg-7',
      tenantId,
      teacherId: 'usr-teacher-4',
      classId: 'cls-3a',
      subject: 'Morning Homeroom',
      isHomeroom: true,
      scheduleTime: '08:30 AM',
      active: true,
    },
  ];

  const students: StudentRecord[] = [
    {
      id: 'stu-1042',
      tenantId,
      studentCode: 'OAK-1042',
      name: 'Aarav Sharma',
      classId: 'cls-8a',
      className: 'Grade 8 — Section A',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1048',
      tenantId,
      studentCode: 'OAK-1048',
      name: 'Chloe Alvarez',
      classId: 'cls-8a',
      className: 'Grade 8 — Section A',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1053',
      tenantId,
      studentCode: 'OAK-1053',
      name: 'Elena Rostova',
      classId: 'cls-8a',
      className: 'Grade 8 — Section A',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1061',
      tenantId,
      studentCode: 'OAK-1061',
      name: "Liam O'Connor",
      classId: 'cls-8a',
      className: 'Grade 8 — Section A',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1067',
      tenantId,
      studentCode: 'OAK-1067',
      name: 'Nadia Hassan',
      classId: 'cls-8a',
      className: 'Grade 8 — Section A',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1074',
      tenantId,
      studentCode: 'OAK-1074',
      name: 'Samuel Kim',
      classId: 'cls-8a',
      className: 'Grade 8 — Section A',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1108',
      tenantId,
      studentCode: 'OAK-1108',
      name: 'Maya Lin',
      classId: 'cls-6b',
      className: 'Grade 6 — Section B',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1112',
      tenantId,
      studentCode: 'OAK-1112',
      name: 'Ethan Brooks',
      classId: 'cls-6b',
      className: 'Grade 6 — Section B',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1119',
      tenantId,
      studentCode: 'OAK-1119',
      name: 'Sofia Patel',
      classId: 'cls-6b',
      className: 'Grade 6 — Section B',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1215',
      tenantId,
      studentCode: 'OAK-1215',
      name: 'Leo Lin',
      classId: 'cls-3a',
      className: 'Grade 3 — Section A',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1220',
      tenantId,
      studentCode: 'OAK-1220',
      name: 'Noah Carter',
      classId: 'cls-3a',
      className: 'Grade 3 — Section A',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1301',
      tenantId,
      studentCode: 'OAK-1301',
      name: 'Zoe Mercer',
      classId: 'cls-8b',
      className: 'Grade 8 — Section B',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1305',
      tenantId,
      studentCode: 'OAK-1305',
      name: 'Lucas Bennett',
      classId: 'cls-8b',
      className: 'Grade 8 — Section B',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1402',
      tenantId,
      studentCode: 'OAK-1402',
      name: 'Priya Nair',
      classId: 'cls-7a',
      className: 'Grade 7 — Section A',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1408',
      tenantId,
      studentCode: 'OAK-1408',
      name: 'Owen Park',
      classId: 'cls-7a',
      className: 'Grade 7 — Section A',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1501',
      tenantId,
      studentCode: 'OAK-1501',
      name: 'Ava Gomez',
      classId: 'cls-7b',
      className: 'Grade 7 — Section B',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
    {
      id: 'stu-1509',
      tenantId,
      studentCode: 'OAK-1509',
      name: 'Mason Reed',
      classId: 'cls-5a',
      className: 'Grade 5 — Section A',
      status: 'Active',
      createdAt: '2026-08-21T08:00:00Z',
    },
  ];

  const guardianLinks: GuardianLink[] = [
    {
      id: 'lnk-1',
      tenantId,
      guardianId: 'usr-parent-1',
      guardianName: 'Jennifer Lin',
      guardianEmail: 'j.lin@schoolsync-family.org',
      studentId: 'stu-1108',
      studentCode: 'OAK-1108',
      studentName: 'Maya Lin',
      className: 'Grade 6 — Section B',
      relationship: 'Mother',
      status: 'Activated',
      verifiedAt: '2026-08-22T10:00:00Z',
    },
    {
      id: 'lnk-2',
      tenantId,
      guardianId: 'usr-parent-1',
      guardianName: 'Jennifer Lin',
      guardianEmail: 'j.lin@schoolsync-family.org',
      studentId: 'stu-1215',
      studentCode: 'OAK-1215',
      studentName: 'Leo Lin',
      className: 'Grade 3 — Section A',
      relationship: 'Mother',
      status: 'Activated',
      verifiedAt: '2026-12-01T14:40:00Z',
    },
    {
      id: 'lnk-3',
      tenantId,
      guardianId: 'usr-parent-2',
      guardianName: 'Meera Sharma',
      guardianEmail: 'm.sharma@schoolsync-family.org',
      studentId: 'stu-1042',
      studentCode: 'OAK-1042',
      studentName: 'Aarav Sharma',
      className: 'Grade 8 — Section A',
      relationship: 'Mother',
      status: 'Activated',
      verifiedAt: '2026-08-23T11:00:00Z',
    },
    {
      id: 'lnk-4',
      tenantId,
      guardianId: 'usr-parent-3',
      guardianName: 'Tariq Hassan',
      guardianEmail: 't.hassan@schoolsync-family.org',
      studentId: 'stu-1067',
      studentCode: 'OAK-1067',
      studentName: 'Nadia Hassan',
      className: 'Grade 8 — Section A',
      relationship: 'Father',
      status: 'Invited',
    },
  ];

  const sessions: AttendanceSession[] = [];
  const records: AttendanceRecord[] = [];

  // Historical weekdays in Nov 2026 & Dec 1, 2026 for realistic, reconcilable summaries
  const pastWeekdays = [
    '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06',
    '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13',
    '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20',
    '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-27',
    '2026-11-30', '2026-12-01',
  ];

  const addSessionWithStatuses = (
    cls: ClassSection,
    teacher: { id: string; name: string },
    date: string,
    submittedAt: string,
    statusMap: Record<string, AttendanceStatus>,
  ) => {
    const sessId = `sess-${cls.id}-${date}`;
    sessions.push({
      id: sessId,
      tenantId,
      classId: cls.id,
      className: cls.name,
      date,
      sessionName: cls.sessionType,
      teacherId: teacher.id,
      teacherName: teacher.name,
      status: 'Submitted',
      submittedAt,
      version: 1,
    });
    const classStudents = students.filter((s) => s.classId === cls.id && s.status === 'Active');
    for (const stu of classStudents) {
      records.push({
        id: `rec-${sessId}-${stu.id}`,
        tenantId,
        sessionId: sessId,
        classId: cls.id,
        className: cls.name,
        date,
        sessionName: cls.sessionType,
        studentId: stu.id,
        studentCode: stu.studentCode,
        studentName: stu.name,
        status: statusMap[stu.id] || 'Present',
        recordedById: teacher.id,
        recordedByName: teacher.name,
        updatedAt: `${date}T08:45:00Z`,
        correctionCount: 0,
      });
    }
  };

  const cls8a = classes.find((c) => c.id === 'cls-8a')!;
  const cls6b = classes.find((c) => c.id === 'cls-6b')!;
  const cls3a = classes.find((c) => c.id === 'cls-3a')!;
  const cls8b = classes.find((c) => c.id === 'cls-8b')!;
  const cls7a = classes.find((c) => c.id === 'cls-7a')!;

  pastWeekdays.forEach((date, idx) => {
    // Grade 8A past records
    const map8a: Record<string, AttendanceStatus> = {};
    if (idx === 4) map8a['stu-1042'] = 'Late';
    if (idx === 12) map8a['stu-1042'] = 'Absent';
    if (idx === 3 || idx === 11 || idx === 17) map8a['stu-1053'] = 'Late';
    if (idx === 7 || idx === 16) map8a['stu-1053'] = 'Absent';
    // Nadia Hassan below 85% threshold intentionally (~77%)
    if (idx === 2 || idx === 6 || idx === 10 || idx === 15 || idx === 18) map8a['stu-1067'] = 'Absent';
    if (idx === 9) map8a['stu-1067'] = 'Late';
    if (idx === 14) map8a['stu-1061'] = 'Absent';
    addSessionWithStatuses(cls8a, { id: 'usr-teacher-1', name: 'Marcus Vance' }, date, '08:46 AM', map8a);

    // Grade 6B past records (Maya Lin: Nov 24 Absent, Nov 27 Late, rest Present)
    const map6b: Record<string, AttendanceStatus> = {};
    if (date === '2026-11-24') map6b['stu-1108'] = 'Absent';
    if (date === '2026-11-27') map6b['stu-1108'] = 'Late';
    if (idx === 5) map6b['stu-1112'] = 'Absent';
    if (idx === 8) map6b['stu-1119'] = 'Late';
    addSessionWithStatuses(cls6b, { id: 'usr-teacher-2', name: 'David Okafor' }, date, '08:42 AM', map6b);

    // Grade 3A past records (Leo Lin: 100% present through Dec 1)
    addSessionWithStatuses(cls3a, { id: 'usr-teacher-4', name: 'Claire Bennett' }, date, '08:50 AM', {});

    // Grade 8B & 7A sample history for Teacher Class Reports
    const map8b: Record<string, AttendanceStatus> = {};
    if (idx === 4 || idx === 15) map8b['stu-1305'] = 'Absent';
    addSessionWithStatuses(cls8b, { id: 'usr-teacher-1', name: 'Marcus Vance' }, date, '10:20 AM', map8b);

    const map7a: Record<string, AttendanceStatus> = {};
    if (idx === 11) map7a['stu-1408'] = 'Late';
    addSessionWithStatuses(cls7a, { id: 'usr-teacher-1', name: 'Marcus Vance' }, date, '01:08 PM', map7a);
  });

  // Today: 2026-12-02 submitted for 8A and 6B; pending for 7B, 5A, 8B, 7A, 3A
  addSessionWithStatuses(cls8a, { id: 'usr-teacher-1', name: 'Marcus Vance' }, '2026-12-02', '08:48 AM', {
    'stu-1053': 'Late',
    'stu-1067': 'Absent',
  });
  addSessionWithStatuses(cls6b, { id: 'usr-teacher-2', name: 'David Okafor' }, '2026-12-02', '08:42 AM', {});

  const notifications: NotificationItem[] = [
    {
      id: 'not-1',
      tenantId,
      recipientUserId: 'usr-parent-1',
      studentId: 'stu-1108',
      studentName: 'Maya Lin',
      className: 'Grade 6 — Section B',
      date: '2026-11-24',
      title: 'Absence alert',
      message: 'Maya Lin was marked Absent for Grade 6B Morning Homeroom.',
      guidance: 'Contact the school office if this absence was unplanned.',
      type: 'ABSENCE_ALERT',
      read: false,
      deliveryStatus: 'Delivered',
      createdAt: '2026-11-24T09:00:00Z',
    },
  ];

  const auditEvents: AuditEvent[] = [
    {
      id: 'aud-1',
      tenantId,
      timestamp: '2026-12-02T09:12:00Z',
      action: 'ATTENDANCE_CORRECTED',
      actorId: 'usr-teacher-1',
      actorName: 'Marcus Vance',
      actorRole: 'Teacher',
      targetType: 'AttendanceRecord',
      targetId: 'stu-1053',
      summary: 'Elena Rostova (8A): Absent → Late',
      reason: 'Bus delay verified at office',
      before: 'Absent',
      after: 'Late',
    },
    {
      id: 'aud-2',
      tenantId,
      timestamp: '2026-12-01T14:40:00Z',
      action: 'GUARDIAN_LINK_CREATED',
      actorId: 'usr-admin-1',
      actorName: 'Priya Kapoor',
      actorRole: 'Admin',
      targetType: 'GuardianLink',
      targetId: 'lnk-2',
      summary: 'Jennifer Lin ↔ Leo Lin (3A)',
      reason: 'Custody form verified',
    },
    {
      id: 'aud-3',
      tenantId,
      timestamp: '2026-11-30T16:05:00Z',
      action: 'REPORT_EXPORTED',
      actorId: 'usr-admin-1',
      actorName: 'Priya Kapoor',
      actorRole: 'Admin',
      targetType: 'Report',
      targetId: 'nov-2026',
      summary: 'November Monthly Summary (CSV · 17 students)',
    },
  ];

  return {
    tenant: {
      id: tenantId,
      name: 'School Sync',
      academicYear: '2026–2027',
      timezone: 'America/Los_Angeles (PST)',
      cutoffTime: '09:30 AM',
      schoolDate: '2026-12-02',
      lowAttendanceThreshold: 85,
    },
    users,
    classes,
    assignments,
    students,
    guardianLinks,
    sessions,
    records,
    notifications,
    auditEvents,
    outboxQueue: [],
    revokedTokens: [],
  };
}

let cachedDb: DatabaseState | null = null;

export function getDb(): DatabaseState {
  if (cachedDb) return cachedDb;
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      cachedDb = JSON.parse(raw) as DatabaseState;
      return cachedDb;
    }
  } catch {
    // Fallback to fresh seed if corrupted
  }
  cachedDb = createSeedDatabase();
  saveDb();
  return cachedDb;
}

export function saveDb(): void {
  if (!cachedDb) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_FILE, JSON.stringify(cachedDb, null, 2), 'utf-8');
}

export function sanitizeUser(user: StoredUser): UserAccount {
  const { passwordHash: _ignored, ...safe } = user;
  return safe;
}
