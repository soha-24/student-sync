import mongoose, { Schema, type Model } from 'mongoose';
import type {
  AttendanceRecord,
  AttendanceSession,
  AuditEvent,
  ClassSection,
  GuardianLink,
  NotificationItem,
  StudentRecord,
  TeacherAssignment,
} from '../types/index.ts';
import type {
  OutboxEvent,
  PasswordResetTokenRecord,
  RevokedTokenRecord,
  StoredUser,
  TenantConfig,
} from './domain.ts';

const tenantSchema = new Schema<TenantConfig>(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    academicYear: { type: String, required: true },
    timezone: { type: String, required: true },
    cutoffTime: { type: String, required: true },
    schoolDate: { type: String, required: true },
    lowAttendanceThreshold: { type: Number, required: true, default: 85 },
  },
  { versionKey: false },
);

const userSchema = new Schema<StoredUser>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    email: { type: String, required: true },
    name: { type: String, required: true },
    initials: { type: String, required: true },
    role: { type: String, enum: ['admin', 'teacher', 'parent'], required: true },
    subtitle: { type: String, required: true },
    active: { type: Boolean, required: true, default: true },
    passwordHash: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false },
);
userSchema.index({ tenantId: 1, email: 1 }, { unique: true });
userSchema.index({ tenantId: 1, role: 1, active: 1 });

const classSchema = new Schema<ClassSection>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    name: { type: String, required: true },
    sessionType: { type: String, required: true },
    cutoffTime: { type: String, required: true },
    academicYear: { type: String, required: true },
    active: { type: Boolean, required: true, default: true },
    homeroomTeacherId: { type: String, required: true },
    homeroomTeacherName: { type: String, required: true },
  },
  { versionKey: false },
);
classSchema.index({ tenantId: 1, academicYear: 1, name: 1 }, { unique: true });
classSchema.index({ tenantId: 1, active: 1 });

const assignmentSchema = new Schema<TeacherAssignment>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    teacherId: { type: String, required: true },
    classId: { type: String, required: true },
    subject: { type: String, required: true },
    isHomeroom: { type: Boolean, required: true, default: false },
    scheduleTime: { type: String, required: true },
    active: { type: Boolean, required: true, default: true },
  },
  { versionKey: false },
);
assignmentSchema.index({ tenantId: 1, teacherId: 1, active: 1 });
assignmentSchema.index({ tenantId: 1, teacherId: 1, classId: 1 });

const studentSchema = new Schema<StudentRecord>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    studentCode: { type: String, required: true },
    name: { type: String, required: true },
    classId: { type: String, required: true },
    className: { type: String, required: true },
    status: { type: String, enum: ['Active', 'Inactive'], required: true, default: 'Active' },
    createdAt: { type: String, required: true },
  },
  { versionKey: false },
);
studentSchema.index({ tenantId: 1, studentCode: 1 }, { unique: true });
studentSchema.index({ tenantId: 1, classId: 1, status: 1 });

const guardianLinkSchema = new Schema<GuardianLink>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    guardianId: { type: String, required: true },
    guardianName: { type: String, required: true },
    guardianEmail: { type: String, required: true },
    studentId: { type: String, required: true },
    studentCode: { type: String, required: true },
    studentName: { type: String, required: true },
    className: { type: String, required: true },
    relationship: { type: String, required: true },
    status: { type: String, enum: ['Activated', 'Invited', 'Revoked'], required: true },
    verifiedAt: { type: String },
  },
  { versionKey: false },
);
guardianLinkSchema.index({ tenantId: 1, guardianId: 1, status: 1 });
guardianLinkSchema.index({ tenantId: 1, studentId: 1, status: 1 });

const attendanceSessionSchema = new Schema<AttendanceSession>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    classId: { type: String, required: true },
    className: { type: String, required: true },
    date: { type: String, required: true },
    sessionName: { type: String, required: true },
    teacherId: { type: String, required: true },
    teacherName: { type: String, required: true },
    status: { type: String, enum: ['Submitted', 'Pending'], required: true },
    submittedAt: { type: String },
    version: { type: Number, required: true, default: 1 },
    idempotencyKey: { type: String },
  },
  { versionKey: false },
);
attendanceSessionSchema.index({ tenantId: 1, classId: 1, date: 1 }, { unique: true });
// A compound sparse index still indexes documents that contain tenantId, even
// when idempotencyKey is missing. Keep uniqueness scoped to actual keys.
attendanceSessionSchema.index(
  { tenantId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

const attendanceRecordSchema = new Schema<AttendanceRecord>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    sessionId: { type: String, required: true },
    classId: { type: String, required: true },
    className: { type: String, required: true },
    date: { type: String, required: true },
    sessionName: { type: String, required: true },
    studentId: { type: String, required: true },
    studentCode: { type: String, required: true },
    studentName: { type: String, required: true },
    status: { type: String, enum: ['Present', 'Late', 'Absent'], required: true },
    recordedById: { type: String, required: true },
    recordedByName: { type: String, required: true },
    updatedAt: { type: String, required: true },
    correctionCount: { type: Number, required: true, default: 0 },
  },
  { versionKey: false },
);
attendanceRecordSchema.index({ tenantId: 1, sessionId: 1, studentId: 1 }, { unique: true });
attendanceRecordSchema.index({ tenantId: 1, studentId: 1, date: -1 });
attendanceRecordSchema.index({ tenantId: 1, classId: 1, date: -1 });

const notificationSchema = new Schema<NotificationItem>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    recipientUserId: { type: String, required: true },
    studentId: { type: String, required: true },
    studentName: { type: String, required: true },
    className: { type: String, required: true },
    date: { type: String, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    guidance: { type: String, required: true },
    type: {
      type: String,
      enum: ['ABSENCE_ALERT', 'LATE_ALERT', 'CORRECTION_UPDATE'],
      required: true,
    },
    read: { type: Boolean, required: true, default: false },
    deliveryStatus: { type: String, enum: ['Delivered', 'Queued', 'Failed'], required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false },
);
notificationSchema.index({ tenantId: 1, recipientUserId: 1, createdAt: -1 });
notificationSchema.index({ tenantId: 1, recipientUserId: 1, studentId: 1, date: 1, type: 1 });

const outboxEventSchema = new Schema<OutboxEvent>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    eventType: {
      type: String,
      enum: ['ABSENCE_ALERT', 'LATE_ALERT', 'CORRECTION_UPDATE'],
      required: true,
    },
    payload: {
      studentId: { type: String, required: true },
      classId: { type: String, required: true },
      date: { type: String, required: true },
      status: { type: String, required: true },
      isCorrection: { type: Boolean, required: true },
    },
    status: {
      type: String,
      enum: ['pending', 'processed', 'failed', 'dead_letter'],
      required: true,
      default: 'pending',
    },
    attempts: { type: Number, required: true, default: 0 },
    nextAttemptAt: { type: String, required: true },
    lastError: { type: String },
    createdAt: { type: String, required: true },
    processedAt: { type: String },
  },
  { versionKey: false },
);
outboxEventSchema.index({ status: 1, nextAttemptAt: 1 });
outboxEventSchema.index({ tenantId: 1, createdAt: -1 });

const auditEventSchema = new Schema<AuditEvent>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    timestamp: { type: String, required: true },
    action: { type: String, required: true },
    actorId: { type: String, required: true },
    actorName: { type: String, required: true },
    actorRole: { type: String, required: true },
    targetType: { type: String, required: true },
    targetId: { type: String, required: true },
    summary: { type: String, required: true },
    reason: { type: String },
    before: { type: String },
    after: { type: String },
  },
  { versionKey: false },
);
auditEventSchema.index({ tenantId: 1, timestamp: -1 });

const revokedTokenSchema = new Schema<RevokedTokenRecord>(
  {
    jti: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    expiresAt: { type: String, required: true },
  },
  { versionKey: false },
);

const passwordResetTokenSchema = new Schema<PasswordResetTokenRecord>(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    userId: { type: String, required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: String, required: true },
    usedAt: { type: String },
    createdAt: { type: String, required: true },
  },
  { versionKey: false },
);
passwordResetTokenSchema.index({ tenantId: 1, userId: 1 });

function getOrCreateModel<T>(name: string, schema: Schema<T>, collectionName: string): Model<T> {
  return (mongoose.models[name] as Model<T>) || mongoose.model<T>(name, schema, collectionName);
}

export const TenantModel = getOrCreateModel('Tenant', tenantSchema, 'tenants');
export const UserModel = getOrCreateModel('User', userSchema, 'users');
export const ClassModel = getOrCreateModel('ClassSection', classSchema, 'classes');
export const AssignmentModel = getOrCreateModel('TeacherAssignment', assignmentSchema, 'teacher_assignments');
export const StudentModel = getOrCreateModel('Student', studentSchema, 'students');
export const GuardianLinkModel = getOrCreateModel('GuardianLink', guardianLinkSchema, 'guardian_links');
export const AttendanceSessionModel = getOrCreateModel(
  'AttendanceSession',
  attendanceSessionSchema,
  'attendance_sessions',
);
export const AttendanceRecordModel = getOrCreateModel(
  'AttendanceRecord',
  attendanceRecordSchema,
  'attendance_records',
);
export const NotificationModel = getOrCreateModel('Notification', notificationSchema, 'notifications');
export const OutboxEventModel = getOrCreateModel('OutboxEvent', outboxEventSchema, 'outbox_events');
export const AuditEventModel = getOrCreateModel('AuditEvent', auditEventSchema, 'audit_events');
export const RevokedTokenModel = getOrCreateModel('RevokedToken', revokedTokenSchema, 'revoked_tokens');
export const PasswordResetTokenModel = getOrCreateModel(
  'PasswordResetToken',
  passwordResetTokenSchema,
  'password_reset_tokens',
);
