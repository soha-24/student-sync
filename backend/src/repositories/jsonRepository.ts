import fs from 'node:fs';
import path from 'node:path';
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
import { ERROR_CODES } from '../constants/index.ts';
import type {
  DatabaseState,
  OutboxEvent,
  PasswordResetTokenRecord,
  RevokedTokenRecord,
  StoredUser,
  TenantConfig,
} from '../models/domain.ts';
import { AppError } from '../utils/AppError.ts';
import type { DataRepository } from './interfaces.ts';
import { createSeedDatabase } from './seed.ts';

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class JsonRepository implements DataRepository {
  readonly mode = 'json' as const;
  private state: DatabaseState;
  private readonly filePath: string | null;

  constructor(
    filePath: string | null = process.env.SCHOOL_SYNC_DATA_FILE
      ? path.resolve(process.env.SCHOOL_SYNC_DATA_FILE)
      : path.resolve(
          import.meta.dirname,
          '..',
          '..',
          '..',
          'data',
          'school-sync-db.json',
        ),
  ) {
    this.filePath = filePath;
    this.state = this.loadInitialState();
  }

  private loadInitialState(): DatabaseState {
    if (this.filePath) {
      try {
        if (fs.existsSync(this.filePath)) {
          const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as DatabaseState;
          if (!parsed.passwordResetTokens) parsed.passwordResetTokens = [];
          if (!parsed.revokedTokenRecords) parsed.revokedTokenRecords = [];
          if (!parsed.outboxQueue) parsed.outboxQueue = [];
          if (!parsed.revokedTokens) parsed.revokedTokens = [];
          return parsed;
        }
      } catch {
        // Fallback to fresh seed if corrupted
      }
    }
    const seeded = createSeedDatabase();
    this.persist(seeded);
    return seeded;
  }

  private persist(target: DatabaseState = this.state): void {
    if (!this.filePath) return;
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.filePath, JSON.stringify(target, null, 2), 'utf-8');
  }

  async getTenant(tenantId: string): Promise<TenantConfig> {
    if (this.state.tenant.id !== tenantId) {
      throw new AppError(404, 'Tenant configuration not found.', ERROR_CODES.NOT_FOUND);
    }
    return clone(this.state.tenant);
  }

  async findUserByEmailGlobal(email: string): Promise<StoredUser | null> {
    const normalized = email.trim().toLowerCase();
    const found = this.state.users.find((u) => u.email.toLowerCase() === normalized);
    return found ? clone(found) : null;
  }

  async findUserByEmail(tenantId: string, email: string): Promise<StoredUser | null> {
    const normalized = email.trim().toLowerCase();
    const found = this.state.users.find(
      (u) => u.tenantId === tenantId && u.email.toLowerCase() === normalized,
    );
    return found ? clone(found) : null;
  }

  async findUserById(tenantId: string, userId: string): Promise<StoredUser | null> {
    const found = this.state.users.find((u) => u.tenantId === tenantId && u.id === userId);
    return found ? clone(found) : null;
  }

  async findUserByNameAndRole(tenantId: string, name: string, role: Role): Promise<StoredUser | null> {
    const normalized = name.trim().toLowerCase();
    const found = this.state.users.find(
      (u) => u.tenantId === tenantId && u.role === role && u.name.toLowerCase() === normalized,
    );
    return found ? clone(found) : null;
  }

  async listUsersByRole(tenantId: string, role: Role): Promise<StoredUser[]> {
    return clone(this.state.users.filter((u) => u.tenantId === tenantId && u.role === role));
  }

  async createUser(user: StoredUser): Promise<StoredUser> {
    this.state.users.unshift(clone(user));
    this.persist();
    return clone(user);
  }

  async updateUser(
    tenantId: string,
    userId: string,
    patch: Partial<StoredUser>,
  ): Promise<StoredUser | null> {
    const idx = this.state.users.findIndex((u) => u.tenantId === tenantId && u.id === userId);
    if (idx === -1) return null;
    this.state.users[idx] = { ...this.state.users[idx], ...clone(patch) };
    this.persist();
    return clone(this.state.users[idx]);
  }

  async isTokenRevoked(jti: string): Promise<boolean> {
    if (this.state.revokedTokens.includes(jti)) return true;
    return (this.state.revokedTokenRecords ?? []).some((r) => r.jti === jti);
  }

  async revokeToken(record: RevokedTokenRecord): Promise<void> {
    if (!this.state.revokedTokens.includes(record.jti)) {
      this.state.revokedTokens.push(record.jti);
    }
    if (!this.state.revokedTokenRecords) this.state.revokedTokenRecords = [];
    if (!this.state.revokedTokenRecords.some((r) => r.jti === record.jti)) {
      this.state.revokedTokenRecords.push(clone(record));
    }
    this.persist();
  }

  async createPasswordResetToken(record: PasswordResetTokenRecord): Promise<void> {
    if (!this.state.passwordResetTokens) this.state.passwordResetTokens = [];
    this.state.passwordResetTokens.push(clone(record));
    this.persist();
  }

  async findValidPasswordResetToken(tokenHash: string): Promise<PasswordResetTokenRecord | null> {
    const now = new Date().toISOString();
    const found = (this.state.passwordResetTokens ?? []).find(
      (t) => t.tokenHash === tokenHash && !t.usedAt && t.expiresAt > now,
    );
    return found ? clone(found) : null;
  }

  async markPasswordResetTokenUsed(id: string, usedAt: string): Promise<void> {
    const list = this.state.passwordResetTokens ?? [];
    const target = list.find((t) => t.id === id);
    if (target) {
      target.usedAt = usedAt;
      this.persist();
    }
  }

  async listClasses(tenantId: string, onlyActive = false): Promise<ClassSection[]> {
    return clone(
      this.state.classes.filter((c) => c.tenantId === tenantId && (!onlyActive || c.active)),
    );
  }

  async findClassById(tenantId: string, classId: string): Promise<ClassSection | null> {
    const found = this.state.classes.find((c) => c.tenantId === tenantId && c.id === classId);
    return found ? clone(found) : null;
  }

  async findClassByNameAndYear(
    tenantId: string,
    name: string,
    academicYear: string,
  ): Promise<ClassSection | null> {
    const normalized = name.trim().toLowerCase();
    const found = this.state.classes.find(
      (c) =>
        c.tenantId === tenantId &&
        c.academicYear === academicYear &&
        c.name.toLowerCase() === normalized,
    );
    return found ? clone(found) : null;
  }

  async createClass(cls: ClassSection): Promise<ClassSection> {
    this.state.classes.unshift(clone(cls));
    this.persist();
    return clone(cls);
  }

  async updateClass(
    tenantId: string,
    classId: string,
    patch: Partial<ClassSection>,
  ): Promise<ClassSection | null> {
    const idx = this.state.classes.findIndex((c) => c.tenantId === tenantId && c.id === classId);
    if (idx === -1) return null;
    this.state.classes[idx] = { ...this.state.classes[idx], ...clone(patch) };
    this.persist();
    return clone(this.state.classes[idx]);
  }

  async listAssignmentsByTeacher(
    tenantId: string,
    teacherId: string,
    onlyActive = true,
  ): Promise<TeacherAssignment[]> {
    return clone(
      this.state.assignments.filter(
        (a) =>
          a.tenantId === tenantId &&
          a.teacherId === teacherId &&
          (!onlyActive || a.active),
      ),
    );
  }

  async isTeacherAssignedToClass(
    tenantId: string,
    teacherId: string,
    classId: string,
  ): Promise<boolean> {
    return this.state.assignments.some(
      (a) =>
        a.tenantId === tenantId &&
        a.teacherId === teacherId &&
        a.classId === classId &&
        a.active,
    );
  }

  async createAssignment(assignment: TeacherAssignment): Promise<TeacherAssignment> {
    this.state.assignments.push(clone(assignment));
    this.persist();
    return clone(assignment);
  }

  async listStudents(
    tenantId: string,
    filter?: { classId?: string; status?: 'Active' | 'Inactive' },
  ): Promise<StudentRecord[]> {
    return clone(
      this.state.students.filter((s) => {
        if (s.tenantId !== tenantId) return false;
        if (filter?.classId && s.classId !== filter.classId) return false;
        if (filter?.status && s.status !== filter.status) return false;
        return true;
      }),
    );
  }

  async findStudentById(tenantId: string, studentId: string): Promise<StudentRecord | null> {
    const found = this.state.students.find((s) => s.tenantId === tenantId && s.id === studentId);
    return found ? clone(found) : null;
  }

  async findStudentByCode(tenantId: string, studentCode: string): Promise<StudentRecord | null> {
    const normalized = studentCode.trim().toLowerCase();
    const found = this.state.students.find(
      (s) => s.tenantId === tenantId && s.studentCode.toLowerCase() === normalized,
    );
    return found ? clone(found) : null;
  }

  async createStudent(student: StudentRecord): Promise<StudentRecord> {
    this.state.students.unshift(clone(student));
    this.persist();
    return clone(student);
  }

  async updateStudent(
    tenantId: string,
    studentId: string,
    patch: Partial<StudentRecord>,
  ): Promise<StudentRecord | null> {
    const idx = this.state.students.findIndex((s) => s.tenantId === tenantId && s.id === studentId);
    if (idx === -1) return null;
    this.state.students[idx] = { ...this.state.students[idx], ...clone(patch) };
    this.persist();
    return clone(this.state.students[idx]);
  }

  async listGuardianLinks(
    tenantId: string,
    filter?: { guardianId?: string; studentId?: string; status?: GuardianLink['status'] },
  ): Promise<GuardianLink[]> {
    return clone(
      this.state.guardianLinks.filter((l) => {
        if (l.tenantId !== tenantId) return false;
        if (filter?.guardianId && l.guardianId !== filter.guardianId) return false;
        if (filter?.studentId && l.studentId !== filter.studentId) return false;
        if (filter?.status && l.status !== filter.status) return false;
        return true;
      }),
    );
  }

  async findGuardianLinkById(tenantId: string, linkId: string): Promise<GuardianLink | null> {
    const found = this.state.guardianLinks.find((l) => l.tenantId === tenantId && l.id === linkId);
    return found ? clone(found) : null;
  }

  async findActiveGuardianLink(
    tenantId: string,
    guardianId: string,
    studentId: string,
  ): Promise<GuardianLink | null> {
    const found = this.state.guardianLinks.find(
      (l) =>
        l.tenantId === tenantId &&
        l.guardianId === guardianId &&
        l.studentId === studentId &&
        l.status === 'Activated',
    );
    return found ? clone(found) : null;
  }

  async createGuardianLink(link: GuardianLink): Promise<GuardianLink> {
    this.state.guardianLinks.unshift(clone(link));
    this.persist();
    return clone(link);
  }

  async updateGuardianLink(
    tenantId: string,
    linkId: string,
    patch: Partial<GuardianLink>,
  ): Promise<GuardianLink | null> {
    const idx = this.state.guardianLinks.findIndex(
      (l) => l.tenantId === tenantId && l.id === linkId,
    );
    if (idx === -1) return null;
    this.state.guardianLinks[idx] = { ...this.state.guardianLinks[idx], ...clone(patch) };
    this.persist();
    return clone(this.state.guardianLinks[idx]);
  }

  async listSessions(
    tenantId: string,
    filter?: { date?: string; classId?: string; status?: AttendanceSession['status'] },
  ): Promise<AttendanceSession[]> {
    return clone(
      this.state.sessions.filter((s) => {
        if (s.tenantId !== tenantId) return false;
        if (filter?.date && s.date !== filter.date) return false;
        if (filter?.classId && s.classId !== filter.classId) return false;
        if (filter?.status && s.status !== filter.status) return false;
        return true;
      }),
    );
  }

  async findSessionByClassAndDate(
    tenantId: string,
    classId: string,
    date: string,
  ): Promise<AttendanceSession | null> {
    const found = this.state.sessions.find(
      (s) => s.tenantId === tenantId && s.classId === classId && s.date === date,
    );
    return found ? clone(found) : null;
  }

  async findSessionByIdempotencyKey(
    tenantId: string,
    idempotencyKey: string,
  ): Promise<AttendanceSession | null> {
    const found = this.state.sessions.find(
      (s) => s.tenantId === tenantId && s.idempotencyKey === idempotencyKey,
    );
    return found ? clone(found) : null;
  }

  async createSession(session: AttendanceSession): Promise<AttendanceSession> {
    const conflict = this.state.sessions.some(
      (s) =>
        s.tenantId === session.tenantId &&
        s.classId === session.classId &&
        s.date === session.date &&
        s.status === 'Submitted',
    );
    if (conflict) {
      throw new AppError(
        409,
        `Attendance for ${session.className} on ${session.date} has already been submitted.`,
        ERROR_CODES.CONFLICT,
      );
    }
    this.state.sessions.push(clone(session));
    this.persist();
    return clone(session);
  }

  async listRecords(
    tenantId: string,
    filter?: { date?: string; classId?: string; classIds?: string[]; studentId?: string },
  ): Promise<AttendanceRecord[]> {
    return clone(
      this.state.records.filter((r) => {
        if (r.tenantId !== tenantId) return false;
        if (filter?.date && r.date !== filter.date) return false;
        if (filter?.classId && r.classId !== filter.classId) return false;
        if (filter?.classIds && !filter.classIds.includes(r.classId)) return false;
        if (filter?.studentId && r.studentId !== filter.studentId) return false;
        return true;
      }),
    );
  }

  async findRecordById(tenantId: string, recordId: string): Promise<AttendanceRecord | null> {
    const found = this.state.records.find((r) => r.tenantId === tenantId && r.id === recordId);
    return found ? clone(found) : null;
  }

  async createRecords(records: AttendanceRecord[]): Promise<AttendanceRecord[]> {
    this.state.records.push(...clone(records));
    this.persist();
    return clone(records);
  }

  async updateRecordWithVersion(
    tenantId: string,
    recordId: string,
    expectedUpdatedAt: string | undefined,
    patch: Partial<AttendanceRecord>,
  ): Promise<{ record: AttendanceRecord | null; conflict: boolean }> {
    const idx = this.state.records.findIndex(
      (r) => r.tenantId === tenantId && r.id === recordId,
    );
    if (idx === -1) return { record: null, conflict: false };
    if (expectedUpdatedAt && this.state.records[idx].updatedAt !== expectedUpdatedAt) {
      return { record: null, conflict: true };
    }
    this.state.records[idx] = { ...this.state.records[idx], ...clone(patch) };
    this.persist();
    return { record: clone(this.state.records[idx]), conflict: false };
  }

  async listNotificationsForRecipient(
    tenantId: string,
    recipientUserId: string,
  ): Promise<NotificationItem[]> {
    return clone(
      this.state.notifications
        .filter((n) => n.tenantId === tenantId && n.recipientUserId === recipientUserId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
  }

  async findNotificationById(
    tenantId: string,
    notificationId: string,
    recipientUserId: string,
  ): Promise<NotificationItem | null> {
    const found = this.state.notifications.find(
      (n) =>
        n.tenantId === tenantId &&
        n.id === notificationId &&
        n.recipientUserId === recipientUserId,
    );
    return found ? clone(found) : null;
  }

  async findDuplicateNotification(
    tenantId: string,
    recipientUserId: string,
    studentId: string,
    date: string,
    type: NotificationItem['type'],
  ): Promise<NotificationItem | null> {
    const found = this.state.notifications.find(
      (n) =>
        n.tenantId === tenantId &&
        n.recipientUserId === recipientUserId &&
        n.studentId === studentId &&
        n.date === date &&
        n.type === type,
    );
    return found ? clone(found) : null;
  }

  async createNotification(notification: NotificationItem): Promise<NotificationItem> {
    this.state.notifications.unshift(clone(notification));
    this.persist();
    return clone(notification);
  }

  async markNotificationRead(
    tenantId: string,
    notificationId: string,
    recipientUserId: string,
  ): Promise<NotificationItem | null> {
    const idx = this.state.notifications.findIndex(
      (n) =>
        n.tenantId === tenantId &&
        n.id === notificationId &&
        n.recipientUserId === recipientUserId,
    );
    if (idx === -1) return null;
    this.state.notifications[idx].read = true;
    this.persist();
    return clone(this.state.notifications[idx]);
  }

  async markAllNotificationsRead(tenantId: string, recipientUserId: string): Promise<void> {
    let changed = false;
    for (const n of this.state.notifications) {
      if (n.tenantId === tenantId && n.recipientUserId === recipientUserId && !n.read) {
        n.read = true;
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  async enqueueOutboxEvent(event: OutboxEvent): Promise<OutboxEvent> {
    this.state.outboxQueue.push(clone(event));
    this.persist();
    return clone(event);
  }

  async listPendingOutboxEvents(nowIso: string, limit = 25): Promise<OutboxEvent[]> {
    return clone(
      this.state.outboxQueue
        .filter(
          (e) =>
            (e.status === 'pending' || e.status === 'failed') &&
            e.nextAttemptAt <= nowIso,
        )
        .slice(0, limit),
    );
  }

  async updateOutboxEvent(id: string, patch: Partial<OutboxEvent>): Promise<void> {
    const idx = this.state.outboxQueue.findIndex((e) => e.id === id);
    if (idx === -1) return;
    this.state.outboxQueue[idx] = { ...this.state.outboxQueue[idx], ...clone(patch) };
    this.persist();
  }

  async listAuditEvents(tenantId: string): Promise<AuditEvent[]> {
    return clone(
      this.state.auditEvents
        .filter((e) => e.tenantId === tenantId)
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    );
  }

  async appendAuditEvent(event: AuditEvent): Promise<AuditEvent> {
    this.state.auditEvents.unshift(clone(event));
    this.persist();
    return clone(event);
  }
}
