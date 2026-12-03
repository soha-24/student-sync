export type Role = 'admin' | 'teacher' | 'parent';

export type AttendanceStatus = 'Present' | 'Late' | 'Absent';

export interface UserAccount {
  id: string;
  tenantId: string;
  email: string;
  name: string;
  initials: string;
  role: Role;
  subtitle: string;
  active: boolean;
  createdAt: string;
}

export interface ClassSection {
  id: string;
  tenantId: string;
  name: string;
  sessionType: string;
  cutoffTime: string;
  academicYear: string;
  active: boolean;
  homeroomTeacherId: string;
  homeroomTeacherName: string;
}

export interface TeacherAssignment {
  id: string;
  tenantId: string;
  teacherId: string;
  classId: string;
  subject: string;
  isHomeroom: boolean;
  scheduleTime: string;
  active: boolean;
}

export interface StudentRecord {
  id: string;
  tenantId: string;
  studentCode: string;
  name: string;
  classId: string;
  className: string;
  status: 'Active' | 'Inactive';
  createdAt: string;
}

export interface GuardianLink {
  id: string;
  tenantId: string;
  guardianId: string;
  guardianName: string;
  guardianEmail: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  className: string;
  relationship: string;
  status: 'Activated' | 'Invited' | 'Revoked';
  verifiedAt?: string;
}

export interface AttendanceSession {
  id: string;
  tenantId: string;
  classId: string;
  className: string;
  date: string;
  sessionName: string;
  teacherId: string;
  teacherName: string;
  status: 'Submitted' | 'Pending';
  submittedAt?: string;
  version: number;
  idempotencyKey?: string;
}

export interface AttendanceRecord {
  id: string;
  tenantId: string;
  sessionId: string;
  classId: string;
  className: string;
  date: string;
  sessionName: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  status: AttendanceStatus;
  recordedById: string;
  recordedByName: string;
  updatedAt: string;
  correctionCount: number;
}

export interface NotificationItem {
  id: string;
  tenantId: string;
  recipientUserId: string;
  studentId: string;
  studentName: string;
  className: string;
  date: string;
  title: string;
  message: string;
  guidance: string;
  type: 'ABSENCE_ALERT' | 'LATE_ALERT' | 'CORRECTION_UPDATE';
  read: boolean;
  deliveryStatus: 'Delivered' | 'Queued' | 'Failed';
  createdAt: string;
}

export interface AuditEvent {
  id: string;
  tenantId: string;
  timestamp: string;
  action: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  targetType: string;
  targetId: string;
  summary: string;
  reason?: string;
  before?: string;
  after?: string;
}
