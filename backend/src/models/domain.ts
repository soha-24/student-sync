import type {
  AttendanceRecord,
  AttendanceSession,
  AuditEvent,
  ClassSection,
  GuardianLink,
  NotificationItem,
  StudentRecord,
  TeacherAssignment,
  UserAccount,
} from '../types/index.ts';

export interface TenantConfig {
  id: string;
  name: string;
  academicYear: string;
  timezone: string;
  cutoffTime: string;
  schoolDate: string;
  lowAttendanceThreshold: number;
}

export interface StoredUser extends UserAccount {
  passwordHash: string;
}

export interface OutboxEvent {
  id: string;
  tenantId: string;
  eventType: 'ABSENCE_ALERT' | 'LATE_ALERT' | 'CORRECTION_UPDATE';
  payload: {
    studentId: string;
    classId: string;
    date: string;
    status: string;
    isCorrection: boolean;
  };
  status: 'pending' | 'processed' | 'failed' | 'dead_letter';
  attempts: number;
  nextAttemptAt: string;
  lastError?: string;
  createdAt: string;
  processedAt?: string;
}

export interface PasswordResetTokenRecord {
  id: string;
  tenantId: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  usedAt?: string;
  createdAt: string;
}

export interface RevokedTokenRecord {
  jti: string;
  tenantId: string;
  expiresAt: string;
}

export interface DatabaseState {
  tenant: TenantConfig;
  users: StoredUser[];
  classes: ClassSection[];
  assignments: TeacherAssignment[];
  students: StudentRecord[];
  guardianLinks: GuardianLink[];
  sessions: AttendanceSession[];
  records: AttendanceRecord[];
  notifications: NotificationItem[];
  auditEvents: AuditEvent[];
  outboxQueue: OutboxEvent[];
  revokedTokens: string[];
  revokedTokenRecords?: RevokedTokenRecord[];
  passwordResetTokens?: PasswordResetTokenRecord[];
}
