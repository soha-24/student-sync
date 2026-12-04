import type {
  AttendanceRecord,
  AttendanceSession,
  AuditEvent,
  ClassSection,
  GuardianLink,
  NotificationItem,
  Role,
  StudentRecord,
  TeacherAssignment,
} from '../types/index.ts';
import type {
  OutboxEvent,
  PasswordResetTokenRecord,
  RevokedTokenRecord,
  StoredUser,
  TenantConfig,
} from '../models/domain.ts';

export interface DataRepository {
  readonly mode: 'mongodb' | 'json';

  // Tenant
  getTenant(tenantId: string): Promise<TenantConfig>;

  // Users
  findUserByEmailGlobal(email: string): Promise<StoredUser | null>;
  findUserByEmail(tenantId: string, email: string): Promise<StoredUser | null>;
  findUserById(tenantId: string, userId: string): Promise<StoredUser | null>;
  findUserByNameAndRole(tenantId: string, name: string, role: Role): Promise<StoredUser | null>;
  listUsersByRole(tenantId: string, role: Role): Promise<StoredUser[]>;
  createUser(user: StoredUser): Promise<StoredUser>;
  updateUser(tenantId: string, userId: string, patch: Partial<StoredUser>): Promise<StoredUser | null>;

  // Auth tokens
  isTokenRevoked(jti: string): Promise<boolean>;
  revokeToken(record: RevokedTokenRecord): Promise<void>;
  createPasswordResetToken(record: PasswordResetTokenRecord): Promise<void>;
  findValidPasswordResetToken(tokenHash: string): Promise<PasswordResetTokenRecord | null>;
  markPasswordResetTokenUsed(id: string, usedAt: string): Promise<void>;

  // Classes
  listClasses(tenantId: string, onlyActive?: boolean): Promise<ClassSection[]>;
  findClassById(tenantId: string, classId: string): Promise<ClassSection | null>;
  findClassByNameAndYear(tenantId: string, name: string, academicYear: string): Promise<ClassSection | null>;
  createClass(cls: ClassSection): Promise<ClassSection>;
  updateClass(tenantId: string, classId: string, patch: Partial<ClassSection>): Promise<ClassSection | null>;

  // Teacher Assignments
  listAssignmentsByTeacher(tenantId: string, teacherId: string, onlyActive?: boolean): Promise<TeacherAssignment[]>;
  isTeacherAssignedToClass(tenantId: string, teacherId: string, classId: string): Promise<boolean>;
  createAssignment(assignment: TeacherAssignment): Promise<TeacherAssignment>;

  // Students
  listStudents(tenantId: string, filter?: { classId?: string; status?: 'Active' | 'Inactive' }): Promise<StudentRecord[]>;
  findStudentById(tenantId: string, studentId: string): Promise<StudentRecord | null>;
  findStudentByCode(tenantId: string, studentCode: string): Promise<StudentRecord | null>;
  createStudent(student: StudentRecord): Promise<StudentRecord>;
  updateStudent(tenantId: string, studentId: string, patch: Partial<StudentRecord>): Promise<StudentRecord | null>;

  // Guardian Links
  listGuardianLinks(
    tenantId: string,
    filter?: { guardianId?: string; studentId?: string; status?: GuardianLink['status'] },
  ): Promise<GuardianLink[]>;
  findGuardianLinkById(tenantId: string, linkId: string): Promise<GuardianLink | null>;
  findActiveGuardianLink(tenantId: string, guardianId: string, studentId: string): Promise<GuardianLink | null>;
  createGuardianLink(link: GuardianLink): Promise<GuardianLink>;
  updateGuardianLink(tenantId: string, linkId: string, patch: Partial<GuardianLink>): Promise<GuardianLink | null>;

  // Attendance Sessions & Records
  listSessions(tenantId: string, filter?: { date?: string; classId?: string; status?: AttendanceSession['status'] }): Promise<AttendanceSession[]>;
  findSessionByClassAndDate(tenantId: string, classId: string, date: string): Promise<AttendanceSession | null>;
  findSessionByIdempotencyKey(tenantId: string, idempotencyKey: string): Promise<AttendanceSession | null>;
  createSession(session: AttendanceSession): Promise<AttendanceSession>;

  listRecords(
    tenantId: string,
    filter?: {
      date?: string;
      classId?: string;
      classIds?: string[];
      studentId?: string;
    },
  ): Promise<AttendanceRecord[]>;
  findRecordById(tenantId: string, recordId: string): Promise<AttendanceRecord | null>;
  createRecords(records: AttendanceRecord[]): Promise<AttendanceRecord[]>;
  updateRecordWithVersion(
    tenantId: string,
    recordId: string,
    expectedUpdatedAt: string | undefined,
    patch: Partial<AttendanceRecord>,
  ): Promise<{ record: AttendanceRecord | null; conflict: boolean }>;

  // Notifications & Outbox
  listNotificationsForRecipient(tenantId: string, recipientUserId: string): Promise<NotificationItem[]>;
  findNotificationById(tenantId: string, notificationId: string, recipientUserId: string): Promise<NotificationItem | null>;
  findDuplicateNotification(
    tenantId: string,
    recipientUserId: string,
    studentId: string,
    date: string,
    type: NotificationItem['type'],
  ): Promise<NotificationItem | null>;
  createNotification(notification: NotificationItem): Promise<NotificationItem>;
  markNotificationRead(tenantId: string, notificationId: string, recipientUserId: string): Promise<NotificationItem | null>;
  markAllNotificationsRead(tenantId: string, recipientUserId: string): Promise<void>;

  enqueueOutboxEvent(event: OutboxEvent): Promise<OutboxEvent>;
  listPendingOutboxEvents(nowIso: string, limit?: number): Promise<OutboxEvent[]>;
  updateOutboxEvent(id: string, patch: Partial<OutboxEvent>): Promise<void>;

  // Audit Events
  listAuditEvents(tenantId: string): Promise<AuditEvent[]>;
  appendAuditEvent(event: AuditEvent): Promise<AuditEvent>;
}
