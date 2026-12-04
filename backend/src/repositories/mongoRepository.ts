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
  OutboxEvent,
  PasswordResetTokenRecord,
  RevokedTokenRecord,
  StoredUser,
  TenantConfig,
} from '../models/domain.ts';
import {
  AssignmentModel,
  AttendanceRecordModel,
  AttendanceSessionModel,
  AuditEventModel,
  ClassModel,
  GuardianLinkModel,
  NotificationModel,
  OutboxEventModel,
  PasswordResetTokenModel,
  RevokedTokenModel,
  StudentModel,
  TenantModel,
  UserModel,
} from '../models/mongooseSchemas.ts';
import { AppError } from '../utils/AppError.ts';
import type { DataRepository } from './interfaces.ts';
import { createSeedDatabase } from './seed.ts';

function stripDoc<T>(doc: unknown): T {
  const { _id: _ignored, ...rest } = doc as Record<string, unknown>;
  return rest as T;
}

function stripDocOrNull<T>(doc: unknown): T | null {
  return doc ? stripDoc<T>(doc) : null;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function seedCollectionIdempotently<T extends { id: string }>(
  model: {
    bulkWrite: (ops: Array<{ updateOne: { filter: { id: string }; update: { $setOnInsert: T }; upsert: true } }>) => Promise<unknown>;
  },
  docs: T[],
): Promise<void> {
  if (docs.length === 0) return;
  await model.bulkWrite(
    docs.map((doc) => ({
      updateOne: {
        filter: { id: doc.id },
        update: { $setOnInsert: doc },
        upsert: true,
      },
    })),
  );
}

export class MongoRepository implements DataRepository {
  readonly mode = 'mongodb' as const;

  async seedIfEmpty(): Promise<void> {
    const seed = createSeedDatabase();
    await seedCollectionIdempotently(UserModel, seed.users);
    await seedCollectionIdempotently(ClassModel, seed.classes);
    await seedCollectionIdempotently(AssignmentModel, seed.assignments);
    await seedCollectionIdempotently(StudentModel, seed.students);
    await seedCollectionIdempotently(GuardianLinkModel, seed.guardianLinks);
    await seedCollectionIdempotently(AttendanceSessionModel, seed.sessions);
    await seedCollectionIdempotently(AttendanceRecordModel, seed.records);
    await seedCollectionIdempotently(NotificationModel, seed.notifications);
    await seedCollectionIdempotently(AuditEventModel, seed.auditEvents);
    await TenantModel.updateOne(
      { id: seed.tenant.id },
      { $setOnInsert: seed.tenant },
      { upsert: true },
    );
  }

  async getTenant(tenantId: string): Promise<TenantConfig> {
    const doc = await TenantModel.findOne({ id: tenantId }).lean();
    if (!doc) {
      throw new AppError(404, 'Tenant configuration not found.', ERROR_CODES.NOT_FOUND);
    }
    return stripDoc<TenantConfig>(doc);
  }

  async findUserByEmailGlobal(email: string): Promise<StoredUser | null> {
    const doc = await UserModel.findOne({ email: email.trim().toLowerCase() }).lean();
    return stripDocOrNull<StoredUser>(doc);
  }

  async findUserByEmail(tenantId: string, email: string): Promise<StoredUser | null> {
    const doc = await UserModel.findOne({ tenantId, email: email.trim().toLowerCase() }).lean();
    return stripDocOrNull<StoredUser>(doc);
  }

  async findUserById(tenantId: string, userId: string): Promise<StoredUser | null> {
    const doc = await UserModel.findOne({ tenantId, id: userId }).lean();
    return stripDocOrNull<StoredUser>(doc);
  }

  async findUserByNameAndRole(
    tenantId: string,
    name: string,
    role: Role,
  ): Promise<StoredUser | null> {
    const doc = await UserModel.findOne({
      tenantId,
      role,
      name: { $regex: new RegExp(`^${escapeRegex(name.trim())}$`, 'i') },
    }).lean();
    return stripDocOrNull<StoredUser>(doc);
  }

  async listUsersByRole(tenantId: string, role: Role): Promise<StoredUser[]> {
    const docs = await UserModel.find({ tenantId, role }).sort({ createdAt: -1 }).lean();
    return docs.map((d) => stripDoc<StoredUser>(d));
  }

  async createUser(user: StoredUser): Promise<StoredUser> {
    await UserModel.create({ ...user, email: user.email.toLowerCase() });
    return user;
  }

  async updateUser(
    tenantId: string,
    userId: string,
    patch: Partial<StoredUser>,
  ): Promise<StoredUser | null> {
    const doc = await UserModel.findOneAndUpdate(
      { tenantId, id: userId },
      { $set: patch },
      { new: true },
    ).lean();
    return stripDocOrNull<StoredUser>(doc);
  }

  async isTokenRevoked(jti: string): Promise<boolean> {
    const count = await RevokedTokenModel.countDocuments({ jti });
    return count > 0;
  }

  async revokeToken(record: RevokedTokenRecord): Promise<void> {
    await RevokedTokenModel.updateOne(
      { jti: record.jti },
      { $setOnInsert: record },
      { upsert: true },
    );
  }

  async createPasswordResetToken(record: PasswordResetTokenRecord): Promise<void> {
    await PasswordResetTokenModel.create(record);
  }

  async findValidPasswordResetToken(tokenHash: string): Promise<PasswordResetTokenRecord | null> {
    const now = new Date().toISOString();
    const doc = await PasswordResetTokenModel.findOne({
      tokenHash,
      $or: [{ usedAt: { $exists: false } }, { usedAt: null }],
      expiresAt: { $gt: now },
    }).lean();
    return stripDocOrNull<PasswordResetTokenRecord>(doc);
  }

  async markPasswordResetTokenUsed(id: string, usedAt: string): Promise<void> {
    await PasswordResetTokenModel.updateOne({ id }, { $set: { usedAt } });
  }

  async listClasses(tenantId: string, onlyActive = false): Promise<ClassSection[]> {
    const query: Record<string, unknown> = { tenantId };
    if (onlyActive) query.active = true;
    const docs = await ClassModel.find(query).lean();
    return docs.map((d) => stripDoc<ClassSection>(d));
  }

  async findClassById(tenantId: string, classId: string): Promise<ClassSection | null> {
    const doc = await ClassModel.findOne({ tenantId, id: classId }).lean();
    return stripDocOrNull<ClassSection>(doc);
  }

  async findClassByNameAndYear(
    tenantId: string,
    name: string,
    academicYear: string,
  ): Promise<ClassSection | null> {
    const doc = await ClassModel.findOne({
      tenantId,
      academicYear,
      name: { $regex: new RegExp(`^${escapeRegex(name.trim())}$`, 'i') },
    }).lean();
    return stripDocOrNull<ClassSection>(doc);
  }

  async createClass(cls: ClassSection): Promise<ClassSection> {
    await ClassModel.create(cls);
    return cls;
  }

  async updateClass(
    tenantId: string,
    classId: string,
    patch: Partial<ClassSection>,
  ): Promise<ClassSection | null> {
    const doc = await ClassModel.findOneAndUpdate(
      { tenantId, id: classId },
      { $set: patch },
      { new: true },
    ).lean();
    return stripDocOrNull<ClassSection>(doc);
  }

  async listAssignmentsByTeacher(
    tenantId: string,
    teacherId: string,
    onlyActive = true,
  ): Promise<TeacherAssignment[]> {
    const query: Record<string, unknown> = { tenantId, teacherId };
    if (onlyActive) query.active = true;
    const docs = await AssignmentModel.find(query).lean();
    return docs.map((d) => stripDoc<TeacherAssignment>(d));
  }

  async isTeacherAssignedToClass(
    tenantId: string,
    teacherId: string,
    classId: string,
  ): Promise<boolean> {
    const count = await AssignmentModel.countDocuments({
      tenantId,
      teacherId,
      classId,
      active: true,
    });
    return count > 0;
  }

  async createAssignment(assignment: TeacherAssignment): Promise<TeacherAssignment> {
    await AssignmentModel.create(assignment);
    return assignment;
  }

  async listStudents(
    tenantId: string,
    filter?: { classId?: string; status?: 'Active' | 'Inactive' },
  ): Promise<StudentRecord[]> {
    const query: Record<string, unknown> = { tenantId };
    if (filter?.classId) query.classId = filter.classId;
    if (filter?.status) query.status = filter.status;
    const docs = await StudentModel.find(query).sort({ createdAt: -1 }).lean();
    return docs.map((d) => stripDoc<StudentRecord>(d));
  }

  async findStudentById(tenantId: string, studentId: string): Promise<StudentRecord | null> {
    const doc = await StudentModel.findOne({ tenantId, id: studentId }).lean();
    return stripDocOrNull<StudentRecord>(doc);
  }

  async findStudentByCode(tenantId: string, studentCode: string): Promise<StudentRecord | null> {
    const doc = await StudentModel.findOne({
      tenantId,
      studentCode: { $regex: new RegExp(`^${escapeRegex(studentCode.trim())}$`, 'i') },
    }).lean();
    return stripDocOrNull<StudentRecord>(doc);
  }

  async createStudent(student: StudentRecord): Promise<StudentRecord> {
    await StudentModel.create(student);
    return student;
  }

  async updateStudent(
    tenantId: string,
    studentId: string,
    patch: Partial<StudentRecord>,
  ): Promise<StudentRecord | null> {
    const doc = await StudentModel.findOneAndUpdate(
      { tenantId, id: studentId },
      { $set: patch },
      { new: true },
    ).lean();
    return stripDocOrNull<StudentRecord>(doc);
  }

  async listGuardianLinks(
    tenantId: string,
    filter?: { guardianId?: string; studentId?: string; status?: GuardianLink['status'] },
  ): Promise<GuardianLink[]> {
    const query: Record<string, unknown> = { tenantId };
    if (filter?.guardianId) query.guardianId = filter.guardianId;
    if (filter?.studentId) query.studentId = filter.studentId;
    if (filter?.status) query.status = filter.status;
    const docs = await GuardianLinkModel.find(query).lean();
    return docs.map((d) => stripDoc<GuardianLink>(d));
  }

  async findGuardianLinkById(tenantId: string, linkId: string): Promise<GuardianLink | null> {
    const doc = await GuardianLinkModel.findOne({ tenantId, id: linkId }).lean();
    return stripDocOrNull<GuardianLink>(doc);
  }

  async findActiveGuardianLink(
    tenantId: string,
    guardianId: string,
    studentId: string,
  ): Promise<GuardianLink | null> {
    const doc = await GuardianLinkModel.findOne({
      tenantId,
      guardianId,
      studentId,
      status: 'Activated',
    }).lean();
    return stripDocOrNull<GuardianLink>(doc);
  }

  async createGuardianLink(link: GuardianLink): Promise<GuardianLink> {
    await GuardianLinkModel.create(link);
    return link;
  }

  async updateGuardianLink(
    tenantId: string,
    linkId: string,
    patch: Partial<GuardianLink>,
  ): Promise<GuardianLink | null> {
    const doc = await GuardianLinkModel.findOneAndUpdate(
      { tenantId, id: linkId },
      { $set: patch },
      { new: true },
    ).lean();
    return stripDocOrNull<GuardianLink>(doc);
  }

  async listSessions(
    tenantId: string,
    filter?: { date?: string; classId?: string; status?: AttendanceSession['status'] },
  ): Promise<AttendanceSession[]> {
    const query: Record<string, unknown> = { tenantId };
    if (filter?.date) query.date = filter.date;
    if (filter?.classId) query.classId = filter.classId;
    if (filter?.status) query.status = filter.status;
    const docs = await AttendanceSessionModel.find(query).lean();
    return docs.map((d) => stripDoc<AttendanceSession>(d));
  }

  async findSessionByClassAndDate(
    tenantId: string,
    classId: string,
    date: string,
  ): Promise<AttendanceSession | null> {
    const doc = await AttendanceSessionModel.findOne({ tenantId, classId, date }).lean();
    return stripDocOrNull<AttendanceSession>(doc);
  }

  async findSessionByIdempotencyKey(
    tenantId: string,
    idempotencyKey: string,
  ): Promise<AttendanceSession | null> {
    const doc = await AttendanceSessionModel.findOne({ tenantId, idempotencyKey }).lean();
    return stripDocOrNull<AttendanceSession>(doc);
  }

  async createSession(session: AttendanceSession): Promise<AttendanceSession> {
    await AttendanceSessionModel.create(session);
    return session;
  }

  async listRecords(
    tenantId: string,
    filter?: { date?: string; classId?: string; classIds?: string[]; studentId?: string },
  ): Promise<AttendanceRecord[]> {
    const query: Record<string, unknown> = { tenantId };
    if (filter?.date) query.date = filter.date;
    if (filter?.classId) query.classId = filter.classId;
    if (filter?.classIds) query.classId = { $in: filter.classIds };
    if (filter?.studentId) query.studentId = filter.studentId;
    const docs = await AttendanceRecordModel.find(query).lean();
    return docs.map((d) => stripDoc<AttendanceRecord>(d));
  }

  async findRecordById(tenantId: string, recordId: string): Promise<AttendanceRecord | null> {
    const doc = await AttendanceRecordModel.findOne({ tenantId, id: recordId }).lean();
    return stripDocOrNull<AttendanceRecord>(doc);
  }

  async createRecords(records: AttendanceRecord[]): Promise<AttendanceRecord[]> {
    if (records.length > 0) {
      await AttendanceRecordModel.insertMany(records);
    }
    return records;
  }

  async updateRecordWithVersion(
    tenantId: string,
    recordId: string,
    expectedUpdatedAt: string | undefined,
    patch: Partial<AttendanceRecord>,
  ): Promise<{ record: AttendanceRecord | null; conflict: boolean }> {
    const filter: Record<string, unknown> = { tenantId, id: recordId };
    if (expectedUpdatedAt) {
      filter.updatedAt = expectedUpdatedAt;
    }
    const updated = await AttendanceRecordModel.findOneAndUpdate(
      filter,
      { $set: patch },
      { new: true },
    ).lean();

    if (updated) {
      return {
        record: stripDoc<AttendanceRecord>(updated),
        conflict: false,
      };
    }

    const exists = await AttendanceRecordModel.countDocuments({ tenantId, id: recordId });
    return { record: null, conflict: exists > 0 };
  }

  async listNotificationsForRecipient(
    tenantId: string,
    recipientUserId: string,
  ): Promise<NotificationItem[]> {
    const docs = await NotificationModel.find({ tenantId, recipientUserId })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map((d) => stripDoc<NotificationItem>(d));
  }

  async findNotificationById(
    tenantId: string,
    notificationId: string,
    recipientUserId: string,
  ): Promise<NotificationItem | null> {
    const doc = await NotificationModel.findOne({
      tenantId,
      id: notificationId,
      recipientUserId,
    }).lean();
    return stripDocOrNull<NotificationItem>(doc);
  }

  async findDuplicateNotification(
    tenantId: string,
    recipientUserId: string,
    studentId: string,
    date: string,
    type: NotificationItem['type'],
  ): Promise<NotificationItem | null> {
    const doc = await NotificationModel.findOne({
      tenantId,
      recipientUserId,
      studentId,
      date,
      type,
    }).lean();
    return stripDocOrNull<NotificationItem>(doc);
  }

  async createNotification(notification: NotificationItem): Promise<NotificationItem> {
    await NotificationModel.create(notification);
    return notification;
  }

  async markNotificationRead(
    tenantId: string,
    notificationId: string,
    recipientUserId: string,
  ): Promise<NotificationItem | null> {
    const doc = await NotificationModel.findOneAndUpdate(
      { tenantId, id: notificationId, recipientUserId },
      { $set: { read: true } },
      { new: true },
    ).lean();
    return stripDocOrNull<NotificationItem>(doc);
  }

  async markAllNotificationsRead(tenantId: string, recipientUserId: string): Promise<void> {
    await NotificationModel.updateMany(
      { tenantId, recipientUserId, read: false },
      { $set: { read: true } },
    );
  }

  async enqueueOutboxEvent(event: OutboxEvent): Promise<OutboxEvent> {
    await OutboxEventModel.create(event);
    return event;
  }

  async listPendingOutboxEvents(nowIso: string, limit = 25): Promise<OutboxEvent[]> {
    const docs = await OutboxEventModel.find({
      status: { $in: ['pending', 'failed'] },
      nextAttemptAt: { $lte: nowIso },
    })
      .limit(limit)
      .lean();
    return docs.map((d) => stripDoc<OutboxEvent>(d));
  }

  async updateOutboxEvent(id: string, patch: Partial<OutboxEvent>): Promise<void> {
    await OutboxEventModel.updateOne({ id }, { $set: patch });
  }

  async listAuditEvents(tenantId: string): Promise<AuditEvent[]> {
    const docs = await AuditEventModel.find({ tenantId }).sort({ timestamp: -1 }).lean();
    return docs.map((d) => stripDoc<AuditEvent>(d));
  }

  async appendAuditEvent(event: AuditEvent): Promise<AuditEvent> {
    await AuditEventModel.create(event);
    return event;
  }
}
