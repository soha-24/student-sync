// scripts/vercel-server.ts
import express2 from "express";

// backend/src/app.ts
import express from "express";

// backend/src/config/env.ts
import crypto from "node:crypto";
import path from "node:path";
import dotenv from "dotenv";
dotenv.config({
  path: [
    path.resolve(import.meta.dirname, "..", "..", "..", ".env"),
    path.resolve(process.cwd(), ".env")
  ],
  quiet: true
});
var DEV_EPHEMERAL_SECRET = crypto.randomBytes(32).toString("hex");
function cleanEnvValue(value) {
  const trimmed = value?.trim() || "";
  if (trimmed.length >= 2 && (trimmed.startsWith('"') && trimmed.endsWith('"') || trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}
function loadEnv() {
  const nodeEnv = process.env.NODE_ENV || "development";
  const authSecret = cleanEnvValue(process.env.AUTH_SECRET);
  if (nodeEnv === "production" && authSecret.length < 32) {
    throw new Error("AUTH_SECRET must be configured with at least 32 characters in production.");
  }
  const parsedPort = Number(process.env.PORT);
  return {
    nodeEnv,
    port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3e3,
    hasExplicitPort: Boolean(process.env.PORT),
    authSecret: authSecret || DEV_EPHEMERAL_SECRET,
    mongodbUri: cleanEnvValue(process.env.MONGODB_URI) || cleanEnvValue(process.env.MONGO_URL),
    corsOrigin: cleanEnvValue(process.env.CORS_ORIGIN),
    logLevel: cleanEnvValue(process.env.LOG_LEVEL) || (nodeEnv === "test" ? "error" : "info"),
    disableHmr: process.env.DISABLE_HMR === "true",
    schoolDateMax: cleanEnvValue(process.env.SCHOOL_DATE_MAX) || "2026-12-03"
  };
}
var env = loadEnv();

// backend/src/config/logger.ts
var REDACTED_KEYS = /* @__PURE__ */ new Set([
  "password",
  "passwordhash",
  "newpassword",
  "token",
  "authorization",
  "cookie",
  "auth_secret",
  "secret",
  "mongodburi"
]);
var LEVEL_RANK = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 99
};
function currentRank() {
  return LEVEL_RANK[env.logLevel.toLowerCase()] ?? LEVEL_RANK.info;
}
function redactValue(value, depth = 0) {
  if (depth > 4 || value === null || value === void 0) return value;
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => redactValue(item, depth + 1));
  const out = {};
  for (const [key, val] of Object.entries(value)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) {
      out[key] = "[REDACTED]";
    } else {
      out[key] = redactValue(val, depth + 1);
    }
  }
  return out;
}
function emit(level, message, meta) {
  if (LEVEL_RANK[level] < currentRank()) return;
  const entry = {
    ts: (/* @__PURE__ */ new Date()).toISOString(),
    level,
    msg: message,
    ...meta ? redactValue(meta) : {}
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}
var logger = {
  debug: (message, meta) => emit("debug", message, meta),
  info: (message, meta) => emit("info", message, meta),
  warn: (message, meta) => emit("warn", message, meta),
  error: (message, meta) => emit("error", message, meta)
};

// backend/src/constants/index.ts
var DEFAULT_TENANT_ID = "schoolsync";
var SESSION_COOKIE_NAME = "school_sync_session";
var SESSION_TTL_MS = 1e3 * 60 * 60 * 12;
var PASSWORD_RESET_TTL_MS = 1e3 * 60 * 15;
var OUTBOX_MAX_ATTEMPTS = 3;
var ATTENDANCE_STATUSES = ["Present", "Late", "Absent"];
var ERROR_CODES = {
  VALIDATION_ERROR: "VALIDATION_ERROR",
  BAD_REQUEST: "BAD_REQUEST",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  RATE_LIMITED: "RATE_LIMITED",
  INTERNAL_ERROR: "INTERNAL_ERROR"
};

// backend/src/utils/AppError.ts
var AppError = class extends Error {
  status;
  code;
  errors;
  constructor(status, message, code, errors = []) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
};

// backend/src/middlewares/errorHandler.ts
function errorHandler(err, req, res, _next) {
  const requestId = req.requestId;
  if (err instanceof AppError) {
    res.status(err.status).json({
      success: false,
      message: err.message,
      error: err.message,
      code: err.code,
      requestId,
      errors: err.errors
    });
    return;
  }
  if (typeof err === "object" && err !== null && "code" in err && err.code === 11e3) {
    res.status(409).json({
      success: false,
      message: "A conflicting record already exists.",
      error: "A conflicting record already exists.",
      code: ERROR_CODES.CONFLICT,
      requestId,
      errors: []
    });
    return;
  }
  logger.error("Unhandled API error", {
    requestId,
    method: req.method,
    path: req.path,
    errorMessage: err instanceof Error ? err.message : "Unknown error",
    ...env.nodeEnv !== "production" && err instanceof Error ? { stack: err.stack } : {}
  });
  const message = env.nodeEnv === "production" ? "An unexpected server error occurred." : err instanceof Error ? err.message : "An unexpected server error occurred.";
  res.status(500).json({
    success: false,
    message,
    error: message,
    code: ERROR_CODES.INTERNAL_ERROR,
    requestId,
    errors: []
  });
}

// backend/src/middlewares/requestId.ts
import crypto2 from "node:crypto";
function requestIdMiddleware(req, res, next) {
  const headerId = req.headers["x-request-id"];
  const id = typeof headerId === "string" && headerId.trim() ? headerId.trim().slice(0, 64) : `req-${crypto2.randomUUID().slice(0, 12)}`;
  req.requestId = id;
  res.setHeader("X-Request-Id", id);
  next();
}

// backend/src/middlewares/requestLogger.ts
function requestLoggerMiddleware(req, res, next) {
  const start = Date.now();
  res.on("finish", () => {
    if (!req.path.startsWith("/api")) return;
    logger.info("HTTP request", {
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Date.now() - start
    });
  });
  next();
}

// backend/src/middlewares/securityHeaders.ts
function securityHeadersMiddleware(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (env.corsOrigin) {
    const allowedOrigins = env.corsOrigin.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
    const origin = req.headers.origin?.replace(/\/+$/, "");
    if (origin && (allowedOrigins.includes("*") || allowedOrigins.includes(origin))) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,X-Request-Id");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
  }
  next();
}

// backend/src/routes/index.ts
import { Router as Router5 } from "express";

// backend/src/config/database.ts
import mongoose2 from "mongoose";

// backend/src/models/mongooseSchemas.ts
import mongoose, { Schema } from "mongoose";
var tenantSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    academicYear: { type: String, required: true },
    timezone: { type: String, required: true },
    cutoffTime: { type: String, required: true },
    schoolDate: { type: String, required: true },
    lowAttendanceThreshold: { type: Number, required: true, default: 85 }
  },
  { versionKey: false }
);
var userSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    email: { type: String, required: true },
    name: { type: String, required: true },
    initials: { type: String, required: true },
    role: { type: String, enum: ["admin", "teacher", "parent"], required: true },
    subtitle: { type: String, required: true },
    active: { type: Boolean, required: true, default: true },
    passwordHash: { type: String, required: true },
    createdAt: { type: String, required: true }
  },
  { versionKey: false }
);
userSchema.index({ tenantId: 1, email: 1 }, { unique: true });
userSchema.index({ tenantId: 1, role: 1, active: 1 });
var classSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    name: { type: String, required: true },
    sessionType: { type: String, required: true },
    cutoffTime: { type: String, required: true },
    academicYear: { type: String, required: true },
    active: { type: Boolean, required: true, default: true },
    homeroomTeacherId: { type: String, required: true },
    homeroomTeacherName: { type: String, required: true }
  },
  { versionKey: false }
);
classSchema.index({ tenantId: 1, academicYear: 1, name: 1 }, { unique: true });
classSchema.index({ tenantId: 1, active: 1 });
var assignmentSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    teacherId: { type: String, required: true },
    classId: { type: String, required: true },
    subject: { type: String, required: true },
    isHomeroom: { type: Boolean, required: true, default: false },
    scheduleTime: { type: String, required: true },
    active: { type: Boolean, required: true, default: true }
  },
  { versionKey: false }
);
assignmentSchema.index({ tenantId: 1, teacherId: 1, active: 1 });
assignmentSchema.index({ tenantId: 1, teacherId: 1, classId: 1 });
var studentSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    studentCode: { type: String, required: true },
    name: { type: String, required: true },
    classId: { type: String, required: true },
    className: { type: String, required: true },
    status: { type: String, enum: ["Active", "Inactive"], required: true, default: "Active" },
    createdAt: { type: String, required: true }
  },
  { versionKey: false }
);
studentSchema.index({ tenantId: 1, studentCode: 1 }, { unique: true });
studentSchema.index({ tenantId: 1, classId: 1, status: 1 });
var guardianLinkSchema = new Schema(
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
    status: { type: String, enum: ["Activated", "Invited", "Revoked"], required: true },
    verifiedAt: { type: String }
  },
  { versionKey: false }
);
guardianLinkSchema.index({ tenantId: 1, guardianId: 1, status: 1 });
guardianLinkSchema.index({ tenantId: 1, studentId: 1, status: 1 });
var attendanceSessionSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    classId: { type: String, required: true },
    className: { type: String, required: true },
    date: { type: String, required: true },
    sessionName: { type: String, required: true },
    teacherId: { type: String, required: true },
    teacherName: { type: String, required: true },
    status: { type: String, enum: ["Submitted", "Pending"], required: true },
    submittedAt: { type: String },
    version: { type: Number, required: true, default: 1 },
    idempotencyKey: { type: String }
  },
  { versionKey: false }
);
attendanceSessionSchema.index({ tenantId: 1, classId: 1, date: 1 }, { unique: true });
attendanceSessionSchema.index(
  { tenantId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } }
);
var attendanceRecordSchema = new Schema(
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
    status: { type: String, enum: ["Present", "Late", "Absent"], required: true },
    recordedById: { type: String, required: true },
    recordedByName: { type: String, required: true },
    updatedAt: { type: String, required: true },
    correctionCount: { type: Number, required: true, default: 0 }
  },
  { versionKey: false }
);
attendanceRecordSchema.index({ tenantId: 1, sessionId: 1, studentId: 1 }, { unique: true });
attendanceRecordSchema.index({ tenantId: 1, studentId: 1, date: -1 });
attendanceRecordSchema.index({ tenantId: 1, classId: 1, date: -1 });
var notificationSchema = new Schema(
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
      enum: ["ABSENCE_ALERT", "LATE_ALERT", "CORRECTION_UPDATE"],
      required: true
    },
    read: { type: Boolean, required: true, default: false },
    deliveryStatus: { type: String, enum: ["Delivered", "Queued", "Failed"], required: true },
    createdAt: { type: String, required: true }
  },
  { versionKey: false }
);
notificationSchema.index({ tenantId: 1, recipientUserId: 1, createdAt: -1 });
notificationSchema.index({ tenantId: 1, recipientUserId: 1, studentId: 1, date: 1, type: 1 });
var outboxEventSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    eventType: {
      type: String,
      enum: ["ABSENCE_ALERT", "LATE_ALERT", "CORRECTION_UPDATE"],
      required: true
    },
    payload: {
      studentId: { type: String, required: true },
      classId: { type: String, required: true },
      date: { type: String, required: true },
      status: { type: String, required: true },
      isCorrection: { type: Boolean, required: true }
    },
    status: {
      type: String,
      enum: ["pending", "processed", "failed", "dead_letter"],
      required: true,
      default: "pending"
    },
    attempts: { type: Number, required: true, default: 0 },
    nextAttemptAt: { type: String, required: true },
    lastError: { type: String },
    createdAt: { type: String, required: true },
    processedAt: { type: String }
  },
  { versionKey: false }
);
outboxEventSchema.index({ status: 1, nextAttemptAt: 1 });
outboxEventSchema.index({ tenantId: 1, createdAt: -1 });
var auditEventSchema = new Schema(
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
    after: { type: String }
  },
  { versionKey: false }
);
auditEventSchema.index({ tenantId: 1, timestamp: -1 });
var revokedTokenSchema = new Schema(
  {
    jti: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    expiresAt: { type: String, required: true }
  },
  { versionKey: false }
);
var passwordResetTokenSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    tenantId: { type: String, required: true },
    userId: { type: String, required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: String, required: true },
    usedAt: { type: String },
    createdAt: { type: String, required: true }
  },
  { versionKey: false }
);
passwordResetTokenSchema.index({ tenantId: 1, userId: 1 });
function getOrCreateModel(name, schema, collectionName) {
  return mongoose.models[name] || mongoose.model(name, schema, collectionName);
}
var TenantModel = getOrCreateModel("Tenant", tenantSchema, "tenants");
var UserModel = getOrCreateModel("User", userSchema, "users");
var ClassModel = getOrCreateModel("ClassSection", classSchema, "classes");
var AssignmentModel = getOrCreateModel("TeacherAssignment", assignmentSchema, "teacher_assignments");
var StudentModel = getOrCreateModel("Student", studentSchema, "students");
var GuardianLinkModel = getOrCreateModel("GuardianLink", guardianLinkSchema, "guardian_links");
var AttendanceSessionModel = getOrCreateModel(
  "AttendanceSession",
  attendanceSessionSchema,
  "attendance_sessions"
);
var AttendanceRecordModel = getOrCreateModel(
  "AttendanceRecord",
  attendanceRecordSchema,
  "attendance_records"
);
var NotificationModel = getOrCreateModel("Notification", notificationSchema, "notifications");
var OutboxEventModel = getOrCreateModel("OutboxEvent", outboxEventSchema, "outbox_events");
var AuditEventModel = getOrCreateModel("AuditEvent", auditEventSchema, "audit_events");
var RevokedTokenModel = getOrCreateModel("RevokedToken", revokedTokenSchema, "revoked_tokens");
var PasswordResetTokenModel = getOrCreateModel(
  "PasswordResetToken",
  passwordResetTokenSchema,
  "password_reset_tokens"
);

// backend/src/repositories/jsonRepository.ts
import fs from "node:fs";
import path2 from "node:path";

// backend/src/utils/crypto.ts
import crypto3 from "node:crypto";
function hashPassword(password) {
  const salt = crypto3.randomBytes(16).toString("hex");
  const derived = crypto3.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto3.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto3.timingSafeEqual(derived, keyBuf);
}
function hashToken(rawToken) {
  return crypto3.createHash("sha256").update(rawToken).digest("hex");
}
function base64UrlEncode(input) {
  return Buffer.from(input).toString("base64").replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
function base64UrlDecode(input) {
  const padded = input + "=".repeat((4 - input.length % 4) % 4);
  return Buffer.from(padded.replaceAll("-", "+").replaceAll("_", "/"), "base64").toString("utf-8");
}
function signSessionToken(user, secret = env.authSecret) {
  const claims = {
    jti: crypto3.randomUUID(),
    sub: user.id,
    tenantId: user.tenantId,
    role: user.role,
    exp: Date.now() + SESSION_TTL_MS
  };
  const payload = base64UrlEncode(JSON.stringify(claims));
  const sig = base64UrlEncode(
    crypto3.createHmac("sha256", secret).update(payload).digest()
  );
  return `${payload}.${sig}`;
}
function verifySignedToken(token, secret = env.authSecret) {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = base64UrlEncode(
    crypto3.createHmac("sha256", secret).update(payload).digest()
  );
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto3.timingSafeEqual(sigBuf, expectedBuf)) return null;
  try {
    const claims = JSON.parse(base64UrlDecode(payload));
    if (!claims.sub || !claims.jti || !claims.tenantId || !claims.exp || Date.now() > claims.exp) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

// backend/src/repositories/seed.ts
function createSeedDatabase() {
  const defaultHash = hashPassword("schoolsync2026");
  const tenantId = DEFAULT_TENANT_ID;
  const users = [
    {
      id: "usr-admin-1",
      tenantId,
      email: "p.kapoor@schoolsync.edu",
      name: "Priya Kapoor",
      initials: "PK",
      role: "admin",
      subtitle: "Administrator",
      active: true,
      createdAt: "2026-08-15T08:00:00Z",
      passwordHash: defaultHash
    },
    {
      id: "usr-teacher-1",
      tenantId,
      email: "m.vance@schoolsync.edu",
      name: "Marcus Vance",
      initials: "MV",
      role: "teacher",
      subtitle: "Homeroom \xB7 Grade 8A",
      active: true,
      createdAt: "2026-08-16T08:00:00Z",
      passwordHash: defaultHash
    },
    {
      id: "usr-teacher-2",
      tenantId,
      email: "d.okafor@schoolsync.edu",
      name: "David Okafor",
      initials: "DO",
      role: "teacher",
      subtitle: "Homeroom \xB7 Grade 6B",
      active: true,
      createdAt: "2026-08-16T08:00:00Z",
      passwordHash: defaultHash
    },
    {
      id: "usr-teacher-3",
      tenantId,
      email: "h.morales@schoolsync.edu",
      name: "Hannah Morales",
      initials: "HM",
      role: "teacher",
      subtitle: "Homeroom \xB7 Grade 7B",
      active: true,
      createdAt: "2026-08-16T08:00:00Z",
      passwordHash: defaultHash
    },
    {
      id: "usr-teacher-4",
      tenantId,
      email: "c.bennett@schoolsync.edu",
      name: "Claire Bennett",
      initials: "CB",
      role: "teacher",
      subtitle: "Homeroom \xB7 Grade 5A",
      active: true,
      createdAt: "2026-08-16T08:00:00Z",
      passwordHash: defaultHash
    },
    {
      id: "usr-parent-1",
      tenantId,
      email: "j.lin@schoolsync-family.org",
      name: "Jennifer Lin",
      initials: "JL",
      role: "parent",
      subtitle: "2 linked students",
      active: true,
      createdAt: "2026-08-20T09:00:00Z",
      passwordHash: defaultHash
    },
    {
      id: "usr-parent-2",
      tenantId,
      email: "m.sharma@schoolsync-family.org",
      name: "Meera Sharma",
      initials: "MS",
      role: "parent",
      subtitle: "1 linked student",
      active: true,
      createdAt: "2026-08-20T09:00:00Z",
      passwordHash: defaultHash
    },
    {
      id: "usr-parent-3",
      tenantId,
      email: "t.hassan@schoolsync-family.org",
      name: "Tariq Hassan",
      initials: "TH",
      role: "parent",
      subtitle: "Pending verification",
      active: true,
      createdAt: "2026-11-28T10:00:00Z",
      passwordHash: defaultHash
    }
  ];
  const classes = [
    {
      id: "cls-8a",
      tenantId,
      name: "Grade 8 \u2014 Section A",
      sessionType: "Morning Homeroom",
      cutoffTime: "09:30 AM",
      academicYear: "2026\u20132027",
      active: true,
      homeroomTeacherId: "usr-teacher-1",
      homeroomTeacherName: "Marcus Vance"
    },
    {
      id: "cls-8b",
      tenantId,
      name: "Grade 8 \u2014 Section B",
      sessionType: "Mathematics",
      cutoffTime: "10:15 AM",
      academicYear: "2026\u20132027",
      active: true,
      homeroomTeacherId: "usr-teacher-1",
      homeroomTeacherName: "Marcus Vance"
    },
    {
      id: "cls-7a",
      tenantId,
      name: "Grade 7 \u2014 Section A",
      sessionType: "Mathematics",
      cutoffTime: "01:00 PM",
      academicYear: "2026\u20132027",
      active: true,
      homeroomTeacherId: "usr-teacher-1",
      homeroomTeacherName: "Marcus Vance"
    },
    {
      id: "cls-7b",
      tenantId,
      name: "Grade 7 \u2014 Section B",
      sessionType: "Morning Homeroom",
      cutoffTime: "09:30 AM",
      academicYear: "2026\u20132027",
      active: true,
      homeroomTeacherId: "usr-teacher-3",
      homeroomTeacherName: "Hannah Morales"
    },
    {
      id: "cls-6b",
      tenantId,
      name: "Grade 6 \u2014 Section B",
      sessionType: "Morning Homeroom",
      cutoffTime: "09:30 AM",
      academicYear: "2026\u20132027",
      active: true,
      homeroomTeacherId: "usr-teacher-2",
      homeroomTeacherName: "David Okafor"
    },
    {
      id: "cls-5a",
      tenantId,
      name: "Grade 5 \u2014 Section A",
      sessionType: "Morning Homeroom",
      cutoffTime: "09:30 AM",
      academicYear: "2026\u20132027",
      active: true,
      homeroomTeacherId: "usr-teacher-4",
      homeroomTeacherName: "Claire Bennett"
    },
    {
      id: "cls-3a",
      tenantId,
      name: "Grade 3 \u2014 Section A",
      sessionType: "Morning Homeroom",
      cutoffTime: "09:30 AM",
      academicYear: "2026\u20132027",
      active: true,
      homeroomTeacherId: "usr-teacher-4",
      homeroomTeacherName: "Claire Bennett"
    }
  ];
  const assignments = [
    { id: "asg-1", tenantId, teacherId: "usr-teacher-1", classId: "cls-8a", subject: "Morning Homeroom", isHomeroom: true, scheduleTime: "08:30 AM", active: true },
    { id: "asg-2", tenantId, teacherId: "usr-teacher-1", classId: "cls-8b", subject: "Mathematics", isHomeroom: false, scheduleTime: "10:15 AM", active: true },
    { id: "asg-3", tenantId, teacherId: "usr-teacher-1", classId: "cls-7a", subject: "Mathematics", isHomeroom: false, scheduleTime: "01:00 PM", active: true },
    { id: "asg-4", tenantId, teacherId: "usr-teacher-2", classId: "cls-6b", subject: "Morning Homeroom", isHomeroom: true, scheduleTime: "08:30 AM", active: true },
    { id: "asg-5", tenantId, teacherId: "usr-teacher-3", classId: "cls-7b", subject: "Morning Homeroom", isHomeroom: true, scheduleTime: "08:30 AM", active: true },
    { id: "asg-6", tenantId, teacherId: "usr-teacher-4", classId: "cls-5a", subject: "Morning Homeroom", isHomeroom: true, scheduleTime: "08:30 AM", active: true },
    { id: "asg-7", tenantId, teacherId: "usr-teacher-4", classId: "cls-3a", subject: "Morning Homeroom", isHomeroom: true, scheduleTime: "08:30 AM", active: true }
  ];
  const students = [
    { id: "stu-1042", tenantId, studentCode: "OAK-1042", name: "Aarav Sharma", classId: "cls-8a", className: "Grade 8 \u2014 Section A", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1048", tenantId, studentCode: "OAK-1048", name: "Chloe Alvarez", classId: "cls-8a", className: "Grade 8 \u2014 Section A", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1053", tenantId, studentCode: "OAK-1053", name: "Elena Rostova", classId: "cls-8a", className: "Grade 8 \u2014 Section A", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1061", tenantId, studentCode: "OAK-1061", name: "Liam O'Connor", classId: "cls-8a", className: "Grade 8 \u2014 Section A", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1067", tenantId, studentCode: "OAK-1067", name: "Nadia Hassan", classId: "cls-8a", className: "Grade 8 \u2014 Section A", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1074", tenantId, studentCode: "OAK-1074", name: "Samuel Kim", classId: "cls-8a", className: "Grade 8 \u2014 Section A", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1108", tenantId, studentCode: "OAK-1108", name: "Maya Lin", classId: "cls-6b", className: "Grade 6 \u2014 Section B", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1112", tenantId, studentCode: "OAK-1112", name: "Ethan Brooks", classId: "cls-6b", className: "Grade 6 \u2014 Section B", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1119", tenantId, studentCode: "OAK-1119", name: "Sofia Patel", classId: "cls-6b", className: "Grade 6 \u2014 Section B", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1215", tenantId, studentCode: "OAK-1215", name: "Leo Lin", classId: "cls-3a", className: "Grade 3 \u2014 Section A", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1220", tenantId, studentCode: "OAK-1220", name: "Noah Carter", classId: "cls-3a", className: "Grade 3 \u2014 Section A", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1301", tenantId, studentCode: "OAK-1301", name: "Zoe Mercer", classId: "cls-8b", className: "Grade 8 \u2014 Section B", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1305", tenantId, studentCode: "OAK-1305", name: "Lucas Bennett", classId: "cls-8b", className: "Grade 8 \u2014 Section B", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1402", tenantId, studentCode: "OAK-1402", name: "Priya Nair", classId: "cls-7a", className: "Grade 7 \u2014 Section A", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1408", tenantId, studentCode: "OAK-1408", name: "Owen Park", classId: "cls-7a", className: "Grade 7 \u2014 Section A", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1501", tenantId, studentCode: "OAK-1501", name: "Ava Gomez", classId: "cls-7b", className: "Grade 7 \u2014 Section B", status: "Active", createdAt: "2026-08-21T08:00:00Z" },
    { id: "stu-1509", tenantId, studentCode: "OAK-1509", name: "Mason Reed", classId: "cls-5a", className: "Grade 5 \u2014 Section A", status: "Active", createdAt: "2026-08-21T08:00:00Z" }
  ];
  const guardianLinks = [
    {
      id: "lnk-1",
      tenantId,
      guardianId: "usr-parent-1",
      guardianName: "Jennifer Lin",
      guardianEmail: "j.lin@schoolsync-family.org",
      studentId: "stu-1108",
      studentCode: "OAK-1108",
      studentName: "Maya Lin",
      className: "Grade 6 \u2014 Section B",
      relationship: "Mother",
      status: "Activated",
      verifiedAt: "2026-08-22T10:00:00Z"
    },
    {
      id: "lnk-2",
      tenantId,
      guardianId: "usr-parent-1",
      guardianName: "Jennifer Lin",
      guardianEmail: "j.lin@schoolsync-family.org",
      studentId: "stu-1215",
      studentCode: "OAK-1215",
      studentName: "Leo Lin",
      className: "Grade 3 \u2014 Section A",
      relationship: "Mother",
      status: "Activated",
      verifiedAt: "2026-12-01T14:40:00Z"
    },
    {
      id: "lnk-3",
      tenantId,
      guardianId: "usr-parent-2",
      guardianName: "Meera Sharma",
      guardianEmail: "m.sharma@schoolsync-family.org",
      studentId: "stu-1042",
      studentCode: "OAK-1042",
      studentName: "Aarav Sharma",
      className: "Grade 8 \u2014 Section A",
      relationship: "Mother",
      status: "Activated",
      verifiedAt: "2026-08-23T11:00:00Z"
    },
    {
      id: "lnk-4",
      tenantId,
      guardianId: "usr-parent-3",
      guardianName: "Tariq Hassan",
      guardianEmail: "t.hassan@schoolsync-family.org",
      studentId: "stu-1067",
      studentCode: "OAK-1067",
      studentName: "Nadia Hassan",
      className: "Grade 8 \u2014 Section A",
      relationship: "Father",
      status: "Invited"
    }
  ];
  const sessions = [];
  const records = [];
  const pastWeekdays = [
    "2026-11-02",
    "2026-11-03",
    "2026-11-04",
    "2026-11-05",
    "2026-11-06",
    "2026-11-09",
    "2026-11-10",
    "2026-11-11",
    "2026-11-12",
    "2026-11-13",
    "2026-11-16",
    "2026-11-17",
    "2026-11-18",
    "2026-11-19",
    "2026-11-20",
    "2026-11-23",
    "2026-11-24",
    "2026-11-25",
    "2026-11-27",
    "2026-11-30",
    "2026-12-01"
  ];
  const addSessionWithStatuses = (cls, teacher, date, submittedAt, statusMap) => {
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
      status: "Submitted",
      submittedAt,
      version: 1
    });
    const classStudents = students.filter((s) => s.classId === cls.id && s.status === "Active");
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
        status: statusMap[stu.id] || "Present",
        recordedById: teacher.id,
        recordedByName: teacher.name,
        updatedAt: `${date}T08:45:00Z`,
        correctionCount: 0
      });
    }
  };
  const cls8a = classes.find((c) => c.id === "cls-8a");
  const cls6b = classes.find((c) => c.id === "cls-6b");
  const cls3a = classes.find((c) => c.id === "cls-3a");
  const cls8b = classes.find((c) => c.id === "cls-8b");
  const cls7a = classes.find((c) => c.id === "cls-7a");
  pastWeekdays.forEach((date, idx) => {
    const map8a = {};
    if (idx === 4) map8a["stu-1042"] = "Late";
    if (idx === 12) map8a["stu-1042"] = "Absent";
    if (idx === 3 || idx === 11 || idx === 17) map8a["stu-1053"] = "Late";
    if (idx === 7 || idx === 16) map8a["stu-1053"] = "Absent";
    if (idx === 2 || idx === 6 || idx === 10 || idx === 15 || idx === 18) map8a["stu-1067"] = "Absent";
    if (idx === 9) map8a["stu-1067"] = "Late";
    if (idx === 14) map8a["stu-1061"] = "Absent";
    addSessionWithStatuses(cls8a, { id: "usr-teacher-1", name: "Marcus Vance" }, date, "08:46 AM", map8a);
    const map6b = {};
    if (date === "2026-11-24") map6b["stu-1108"] = "Absent";
    if (date === "2026-11-27") map6b["stu-1108"] = "Late";
    if (idx === 5) map6b["stu-1112"] = "Absent";
    if (idx === 8) map6b["stu-1119"] = "Late";
    addSessionWithStatuses(cls6b, { id: "usr-teacher-2", name: "David Okafor" }, date, "08:42 AM", map6b);
    addSessionWithStatuses(cls3a, { id: "usr-teacher-4", name: "Claire Bennett" }, date, "08:50 AM", {});
    const map8b = {};
    if (idx === 4 || idx === 15) map8b["stu-1305"] = "Absent";
    addSessionWithStatuses(cls8b, { id: "usr-teacher-1", name: "Marcus Vance" }, date, "10:20 AM", map8b);
    const map7a = {};
    if (idx === 11) map7a["stu-1408"] = "Late";
    addSessionWithStatuses(cls7a, { id: "usr-teacher-1", name: "Marcus Vance" }, date, "01:08 PM", map7a);
  });
  addSessionWithStatuses(cls8a, { id: "usr-teacher-1", name: "Marcus Vance" }, "2026-12-02", "08:48 AM", {
    "stu-1053": "Late",
    "stu-1067": "Absent"
  });
  addSessionWithStatuses(cls6b, { id: "usr-teacher-2", name: "David Okafor" }, "2026-12-02", "08:42 AM", {});
  const notifications2 = [
    {
      id: "not-1",
      tenantId,
      recipientUserId: "usr-parent-1",
      studentId: "stu-1108",
      studentName: "Maya Lin",
      className: "Grade 6 \u2014 Section B",
      date: "2026-11-24",
      title: "Absence alert",
      message: "Maya Lin was marked Absent for Grade 6B Morning Homeroom.",
      guidance: "Contact the school office if this absence was unplanned.",
      type: "ABSENCE_ALERT",
      read: false,
      deliveryStatus: "Delivered",
      createdAt: "2026-11-24T09:00:00Z"
    }
  ];
  const auditEvents = [
    {
      id: "aud-1",
      tenantId,
      timestamp: "2026-12-02T09:12:00Z",
      action: "ATTENDANCE_CORRECTED",
      actorId: "usr-teacher-1",
      actorName: "Marcus Vance",
      actorRole: "Teacher",
      targetType: "AttendanceRecord",
      targetId: "stu-1053",
      summary: "Elena Rostova (8A): Absent \u2192 Late",
      reason: "Bus delay verified at office",
      before: "Absent",
      after: "Late"
    },
    {
      id: "aud-2",
      tenantId,
      timestamp: "2026-12-01T14:40:00Z",
      action: "GUARDIAN_LINK_CREATED",
      actorId: "usr-admin-1",
      actorName: "Priya Kapoor",
      actorRole: "Admin",
      targetType: "GuardianLink",
      targetId: "lnk-2",
      summary: "Jennifer Lin \u2194 Leo Lin (3A)",
      reason: "Custody form verified"
    },
    {
      id: "aud-3",
      tenantId,
      timestamp: "2026-11-30T16:05:00Z",
      action: "REPORT_EXPORTED",
      actorId: "usr-admin-1",
      actorName: "Priya Kapoor",
      actorRole: "Admin",
      targetType: "Report",
      targetId: "nov-2026",
      summary: "November Monthly Summary (CSV \xB7 17 students)"
    }
  ];
  return {
    tenant: {
      id: tenantId,
      name: "School Sync",
      academicYear: "2026\u20132027",
      timezone: "America/Los_Angeles (PST)",
      cutoffTime: "09:30 AM",
      schoolDate: "2026-12-02",
      lowAttendanceThreshold: 85
    },
    users,
    classes,
    assignments,
    students,
    guardianLinks,
    sessions,
    records,
    notifications: notifications2,
    auditEvents,
    outboxQueue: [],
    revokedTokens: [],
    revokedTokenRecords: [],
    passwordResetTokens: []
  };
}

// backend/src/repositories/jsonRepository.ts
function clone(value) {
  return structuredClone(value);
}
var JsonRepository = class {
  mode = "json";
  state;
  filePath;
  constructor(filePath = process.env.SCHOOL_SYNC_DATA_FILE ? path2.resolve(process.env.SCHOOL_SYNC_DATA_FILE) : path2.resolve(
    import.meta.dirname,
    "..",
    "..",
    "..",
    "data",
    "school-sync-db.json"
  )) {
    this.filePath = filePath;
    this.state = this.loadInitialState();
  }
  loadInitialState() {
    if (this.filePath) {
      try {
        if (fs.existsSync(this.filePath)) {
          const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf-8"));
          if (!parsed.passwordResetTokens) parsed.passwordResetTokens = [];
          if (!parsed.revokedTokenRecords) parsed.revokedTokenRecords = [];
          if (!parsed.outboxQueue) parsed.outboxQueue = [];
          if (!parsed.revokedTokens) parsed.revokedTokens = [];
          return parsed;
        }
      } catch {
      }
    }
    const seeded = createSeedDatabase();
    this.persist(seeded);
    return seeded;
  }
  persist(target = this.state) {
    if (!this.filePath) return;
    const dir = path2.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.filePath, JSON.stringify(target, null, 2), "utf-8");
  }
  async getTenant(tenantId) {
    if (this.state.tenant.id !== tenantId) {
      throw new AppError(404, "Tenant configuration not found.", ERROR_CODES.NOT_FOUND);
    }
    return clone(this.state.tenant);
  }
  async findUserByEmailGlobal(email) {
    const normalized = email.trim().toLowerCase();
    const found = this.state.users.find((u) => u.email.toLowerCase() === normalized);
    return found ? clone(found) : null;
  }
  async findUserByEmail(tenantId, email) {
    const normalized = email.trim().toLowerCase();
    const found = this.state.users.find(
      (u) => u.tenantId === tenantId && u.email.toLowerCase() === normalized
    );
    return found ? clone(found) : null;
  }
  async findUserById(tenantId, userId) {
    const found = this.state.users.find((u) => u.tenantId === tenantId && u.id === userId);
    return found ? clone(found) : null;
  }
  async findUserByNameAndRole(tenantId, name, role) {
    const normalized = name.trim().toLowerCase();
    const found = this.state.users.find(
      (u) => u.tenantId === tenantId && u.role === role && u.name.toLowerCase() === normalized
    );
    return found ? clone(found) : null;
  }
  async listUsersByRole(tenantId, role) {
    return clone(this.state.users.filter((u) => u.tenantId === tenantId && u.role === role));
  }
  async createUser(user) {
    this.state.users.unshift(clone(user));
    this.persist();
    return clone(user);
  }
  async updateUser(tenantId, userId, patch) {
    const idx = this.state.users.findIndex((u) => u.tenantId === tenantId && u.id === userId);
    if (idx === -1) return null;
    this.state.users[idx] = { ...this.state.users[idx], ...clone(patch) };
    this.persist();
    return clone(this.state.users[idx]);
  }
  async isTokenRevoked(jti) {
    if (this.state.revokedTokens.includes(jti)) return true;
    return (this.state.revokedTokenRecords ?? []).some((r) => r.jti === jti);
  }
  async revokeToken(record) {
    if (!this.state.revokedTokens.includes(record.jti)) {
      this.state.revokedTokens.push(record.jti);
    }
    if (!this.state.revokedTokenRecords) this.state.revokedTokenRecords = [];
    if (!this.state.revokedTokenRecords.some((r) => r.jti === record.jti)) {
      this.state.revokedTokenRecords.push(clone(record));
    }
    this.persist();
  }
  async createPasswordResetToken(record) {
    if (!this.state.passwordResetTokens) this.state.passwordResetTokens = [];
    this.state.passwordResetTokens.push(clone(record));
    this.persist();
  }
  async findValidPasswordResetToken(tokenHash) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const found = (this.state.passwordResetTokens ?? []).find(
      (t) => t.tokenHash === tokenHash && !t.usedAt && t.expiresAt > now
    );
    return found ? clone(found) : null;
  }
  async markPasswordResetTokenUsed(id, usedAt) {
    const list = this.state.passwordResetTokens ?? [];
    const target = list.find((t) => t.id === id);
    if (target) {
      target.usedAt = usedAt;
      this.persist();
    }
  }
  async listClasses(tenantId, onlyActive = false) {
    return clone(
      this.state.classes.filter((c) => c.tenantId === tenantId && (!onlyActive || c.active))
    );
  }
  async findClassById(tenantId, classId) {
    const found = this.state.classes.find((c) => c.tenantId === tenantId && c.id === classId);
    return found ? clone(found) : null;
  }
  async findClassByNameAndYear(tenantId, name, academicYear) {
    const normalized = name.trim().toLowerCase();
    const found = this.state.classes.find(
      (c) => c.tenantId === tenantId && c.academicYear === academicYear && c.name.toLowerCase() === normalized
    );
    return found ? clone(found) : null;
  }
  async createClass(cls) {
    this.state.classes.unshift(clone(cls));
    this.persist();
    return clone(cls);
  }
  async updateClass(tenantId, classId, patch) {
    const idx = this.state.classes.findIndex((c) => c.tenantId === tenantId && c.id === classId);
    if (idx === -1) return null;
    this.state.classes[idx] = { ...this.state.classes[idx], ...clone(patch) };
    this.persist();
    return clone(this.state.classes[idx]);
  }
  async listAssignmentsByTeacher(tenantId, teacherId, onlyActive = true) {
    return clone(
      this.state.assignments.filter(
        (a) => a.tenantId === tenantId && a.teacherId === teacherId && (!onlyActive || a.active)
      )
    );
  }
  async isTeacherAssignedToClass(tenantId, teacherId, classId) {
    return this.state.assignments.some(
      (a) => a.tenantId === tenantId && a.teacherId === teacherId && a.classId === classId && a.active
    );
  }
  async createAssignment(assignment) {
    this.state.assignments.push(clone(assignment));
    this.persist();
    return clone(assignment);
  }
  async listStudents(tenantId, filter) {
    return clone(
      this.state.students.filter((s) => {
        if (s.tenantId !== tenantId) return false;
        if (filter?.classId && s.classId !== filter.classId) return false;
        if (filter?.status && s.status !== filter.status) return false;
        return true;
      })
    );
  }
  async findStudentById(tenantId, studentId) {
    const found = this.state.students.find((s) => s.tenantId === tenantId && s.id === studentId);
    return found ? clone(found) : null;
  }
  async findStudentByCode(tenantId, studentCode) {
    const normalized = studentCode.trim().toLowerCase();
    const found = this.state.students.find(
      (s) => s.tenantId === tenantId && s.studentCode.toLowerCase() === normalized
    );
    return found ? clone(found) : null;
  }
  async createStudent(student) {
    this.state.students.unshift(clone(student));
    this.persist();
    return clone(student);
  }
  async updateStudent(tenantId, studentId, patch) {
    const idx = this.state.students.findIndex((s) => s.tenantId === tenantId && s.id === studentId);
    if (idx === -1) return null;
    this.state.students[idx] = { ...this.state.students[idx], ...clone(patch) };
    this.persist();
    return clone(this.state.students[idx]);
  }
  async listGuardianLinks(tenantId, filter) {
    return clone(
      this.state.guardianLinks.filter((l) => {
        if (l.tenantId !== tenantId) return false;
        if (filter?.guardianId && l.guardianId !== filter.guardianId) return false;
        if (filter?.studentId && l.studentId !== filter.studentId) return false;
        if (filter?.status && l.status !== filter.status) return false;
        return true;
      })
    );
  }
  async findGuardianLinkById(tenantId, linkId) {
    const found = this.state.guardianLinks.find((l) => l.tenantId === tenantId && l.id === linkId);
    return found ? clone(found) : null;
  }
  async findActiveGuardianLink(tenantId, guardianId, studentId) {
    const found = this.state.guardianLinks.find(
      (l) => l.tenantId === tenantId && l.guardianId === guardianId && l.studentId === studentId && l.status === "Activated"
    );
    return found ? clone(found) : null;
  }
  async createGuardianLink(link) {
    this.state.guardianLinks.unshift(clone(link));
    this.persist();
    return clone(link);
  }
  async updateGuardianLink(tenantId, linkId, patch) {
    const idx = this.state.guardianLinks.findIndex(
      (l) => l.tenantId === tenantId && l.id === linkId
    );
    if (idx === -1) return null;
    this.state.guardianLinks[idx] = { ...this.state.guardianLinks[idx], ...clone(patch) };
    this.persist();
    return clone(this.state.guardianLinks[idx]);
  }
  async listSessions(tenantId, filter) {
    return clone(
      this.state.sessions.filter((s) => {
        if (s.tenantId !== tenantId) return false;
        if (filter?.date && s.date !== filter.date) return false;
        if (filter?.classId && s.classId !== filter.classId) return false;
        if (filter?.status && s.status !== filter.status) return false;
        return true;
      })
    );
  }
  async findSessionByClassAndDate(tenantId, classId, date) {
    const found = this.state.sessions.find(
      (s) => s.tenantId === tenantId && s.classId === classId && s.date === date
    );
    return found ? clone(found) : null;
  }
  async findSessionByIdempotencyKey(tenantId, idempotencyKey) {
    const found = this.state.sessions.find(
      (s) => s.tenantId === tenantId && s.idempotencyKey === idempotencyKey
    );
    return found ? clone(found) : null;
  }
  async createSession(session) {
    const conflict = this.state.sessions.some(
      (s) => s.tenantId === session.tenantId && s.classId === session.classId && s.date === session.date && s.status === "Submitted"
    );
    if (conflict) {
      throw new AppError(
        409,
        `Attendance for ${session.className} on ${session.date} has already been submitted.`,
        ERROR_CODES.CONFLICT
      );
    }
    this.state.sessions.push(clone(session));
    this.persist();
    return clone(session);
  }
  async listRecords(tenantId, filter) {
    return clone(
      this.state.records.filter((r) => {
        if (r.tenantId !== tenantId) return false;
        if (filter?.date && r.date !== filter.date) return false;
        if (filter?.classId && r.classId !== filter.classId) return false;
        if (filter?.classIds && !filter.classIds.includes(r.classId)) return false;
        if (filter?.studentId && r.studentId !== filter.studentId) return false;
        return true;
      })
    );
  }
  async findRecordById(tenantId, recordId) {
    const found = this.state.records.find((r) => r.tenantId === tenantId && r.id === recordId);
    return found ? clone(found) : null;
  }
  async createRecords(records) {
    this.state.records.push(...clone(records));
    this.persist();
    return clone(records);
  }
  async updateRecordWithVersion(tenantId, recordId, expectedUpdatedAt, patch) {
    const idx = this.state.records.findIndex(
      (r) => r.tenantId === tenantId && r.id === recordId
    );
    if (idx === -1) return { record: null, conflict: false };
    if (expectedUpdatedAt && this.state.records[idx].updatedAt !== expectedUpdatedAt) {
      return { record: null, conflict: true };
    }
    this.state.records[idx] = { ...this.state.records[idx], ...clone(patch) };
    this.persist();
    return { record: clone(this.state.records[idx]), conflict: false };
  }
  async listNotificationsForRecipient(tenantId, recipientUserId) {
    return clone(
      this.state.notifications.filter((n) => n.tenantId === tenantId && n.recipientUserId === recipientUserId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    );
  }
  async findNotificationById(tenantId, notificationId, recipientUserId) {
    const found = this.state.notifications.find(
      (n) => n.tenantId === tenantId && n.id === notificationId && n.recipientUserId === recipientUserId
    );
    return found ? clone(found) : null;
  }
  async findDuplicateNotification(tenantId, recipientUserId, studentId, date, type) {
    const found = this.state.notifications.find(
      (n) => n.tenantId === tenantId && n.recipientUserId === recipientUserId && n.studentId === studentId && n.date === date && n.type === type
    );
    return found ? clone(found) : null;
  }
  async createNotification(notification) {
    this.state.notifications.unshift(clone(notification));
    this.persist();
    return clone(notification);
  }
  async markNotificationRead(tenantId, notificationId, recipientUserId) {
    const idx = this.state.notifications.findIndex(
      (n) => n.tenantId === tenantId && n.id === notificationId && n.recipientUserId === recipientUserId
    );
    if (idx === -1) return null;
    this.state.notifications[idx].read = true;
    this.persist();
    return clone(this.state.notifications[idx]);
  }
  async markAllNotificationsRead(tenantId, recipientUserId) {
    let changed = false;
    for (const n of this.state.notifications) {
      if (n.tenantId === tenantId && n.recipientUserId === recipientUserId && !n.read) {
        n.read = true;
        changed = true;
      }
    }
    if (changed) this.persist();
  }
  async enqueueOutboxEvent(event) {
    this.state.outboxQueue.push(clone(event));
    this.persist();
    return clone(event);
  }
  async listPendingOutboxEvents(nowIso, limit = 25) {
    return clone(
      this.state.outboxQueue.filter(
        (e) => (e.status === "pending" || e.status === "failed") && e.nextAttemptAt <= nowIso
      ).slice(0, limit)
    );
  }
  async updateOutboxEvent(id, patch) {
    const idx = this.state.outboxQueue.findIndex((e) => e.id === id);
    if (idx === -1) return;
    this.state.outboxQueue[idx] = { ...this.state.outboxQueue[idx], ...clone(patch) };
    this.persist();
  }
  async listAuditEvents(tenantId) {
    return clone(
      this.state.auditEvents.filter((e) => e.tenantId === tenantId).sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    );
  }
  async appendAuditEvent(event) {
    this.state.auditEvents.unshift(clone(event));
    this.persist();
    return clone(event);
  }
};

// backend/src/repositories/mongoRepository.ts
function stripDoc(doc) {
  const { _id: _ignored, ...rest } = doc;
  return rest;
}
function stripDocOrNull(doc) {
  return doc ? stripDoc(doc) : null;
}
function escapeRegex(str2) {
  return str2.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
async function seedCollectionIdempotently(model, docs) {
  if (docs.length === 0) return;
  await model.bulkWrite(
    docs.map((doc) => ({
      updateOne: {
        filter: { id: doc.id },
        update: { $setOnInsert: doc },
        upsert: true
      }
    }))
  );
}
var MongoRepository = class {
  mode = "mongodb";
  async seedIfEmpty() {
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
      { upsert: true }
    );
  }
  async getTenant(tenantId) {
    const doc = await TenantModel.findOne({ id: tenantId }).lean();
    if (!doc) {
      throw new AppError(404, "Tenant configuration not found.", ERROR_CODES.NOT_FOUND);
    }
    return stripDoc(doc);
  }
  async findUserByEmailGlobal(email) {
    const doc = await UserModel.findOne({ email: email.trim().toLowerCase() }).lean();
    return stripDocOrNull(doc);
  }
  async findUserByEmail(tenantId, email) {
    const doc = await UserModel.findOne({ tenantId, email: email.trim().toLowerCase() }).lean();
    return stripDocOrNull(doc);
  }
  async findUserById(tenantId, userId) {
    const doc = await UserModel.findOne({ tenantId, id: userId }).lean();
    return stripDocOrNull(doc);
  }
  async findUserByNameAndRole(tenantId, name, role) {
    const doc = await UserModel.findOne({
      tenantId,
      role,
      name: { $regex: new RegExp(`^${escapeRegex(name.trim())}$`, "i") }
    }).lean();
    return stripDocOrNull(doc);
  }
  async listUsersByRole(tenantId, role) {
    const docs = await UserModel.find({ tenantId, role }).sort({ createdAt: -1 }).lean();
    return docs.map((d) => stripDoc(d));
  }
  async createUser(user) {
    await UserModel.create({ ...user, email: user.email.toLowerCase() });
    return user;
  }
  async updateUser(tenantId, userId, patch) {
    const doc = await UserModel.findOneAndUpdate(
      { tenantId, id: userId },
      { $set: patch },
      { new: true }
    ).lean();
    return stripDocOrNull(doc);
  }
  async isTokenRevoked(jti) {
    const count = await RevokedTokenModel.countDocuments({ jti });
    return count > 0;
  }
  async revokeToken(record) {
    await RevokedTokenModel.updateOne(
      { jti: record.jti },
      { $setOnInsert: record },
      { upsert: true }
    );
  }
  async createPasswordResetToken(record) {
    await PasswordResetTokenModel.create(record);
  }
  async findValidPasswordResetToken(tokenHash) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const doc = await PasswordResetTokenModel.findOne({
      tokenHash,
      $or: [{ usedAt: { $exists: false } }, { usedAt: null }],
      expiresAt: { $gt: now }
    }).lean();
    return stripDocOrNull(doc);
  }
  async markPasswordResetTokenUsed(id, usedAt) {
    await PasswordResetTokenModel.updateOne({ id }, { $set: { usedAt } });
  }
  async listClasses(tenantId, onlyActive = false) {
    const query = { tenantId };
    if (onlyActive) query.active = true;
    const docs = await ClassModel.find(query).lean();
    return docs.map((d) => stripDoc(d));
  }
  async findClassById(tenantId, classId) {
    const doc = await ClassModel.findOne({ tenantId, id: classId }).lean();
    return stripDocOrNull(doc);
  }
  async findClassByNameAndYear(tenantId, name, academicYear) {
    const doc = await ClassModel.findOne({
      tenantId,
      academicYear,
      name: { $regex: new RegExp(`^${escapeRegex(name.trim())}$`, "i") }
    }).lean();
    return stripDocOrNull(doc);
  }
  async createClass(cls) {
    await ClassModel.create(cls);
    return cls;
  }
  async updateClass(tenantId, classId, patch) {
    const doc = await ClassModel.findOneAndUpdate(
      { tenantId, id: classId },
      { $set: patch },
      { new: true }
    ).lean();
    return stripDocOrNull(doc);
  }
  async listAssignmentsByTeacher(tenantId, teacherId, onlyActive = true) {
    const query = { tenantId, teacherId };
    if (onlyActive) query.active = true;
    const docs = await AssignmentModel.find(query).lean();
    return docs.map((d) => stripDoc(d));
  }
  async isTeacherAssignedToClass(tenantId, teacherId, classId) {
    const count = await AssignmentModel.countDocuments({
      tenantId,
      teacherId,
      classId,
      active: true
    });
    return count > 0;
  }
  async createAssignment(assignment) {
    await AssignmentModel.create(assignment);
    return assignment;
  }
  async listStudents(tenantId, filter) {
    const query = { tenantId };
    if (filter?.classId) query.classId = filter.classId;
    if (filter?.status) query.status = filter.status;
    const docs = await StudentModel.find(query).sort({ createdAt: -1 }).lean();
    return docs.map((d) => stripDoc(d));
  }
  async findStudentById(tenantId, studentId) {
    const doc = await StudentModel.findOne({ tenantId, id: studentId }).lean();
    return stripDocOrNull(doc);
  }
  async findStudentByCode(tenantId, studentCode) {
    const doc = await StudentModel.findOne({
      tenantId,
      studentCode: { $regex: new RegExp(`^${escapeRegex(studentCode.trim())}$`, "i") }
    }).lean();
    return stripDocOrNull(doc);
  }
  async createStudent(student) {
    await StudentModel.create(student);
    return student;
  }
  async updateStudent(tenantId, studentId, patch) {
    const doc = await StudentModel.findOneAndUpdate(
      { tenantId, id: studentId },
      { $set: patch },
      { new: true }
    ).lean();
    return stripDocOrNull(doc);
  }
  async listGuardianLinks(tenantId, filter) {
    const query = { tenantId };
    if (filter?.guardianId) query.guardianId = filter.guardianId;
    if (filter?.studentId) query.studentId = filter.studentId;
    if (filter?.status) query.status = filter.status;
    const docs = await GuardianLinkModel.find(query).lean();
    return docs.map((d) => stripDoc(d));
  }
  async findGuardianLinkById(tenantId, linkId) {
    const doc = await GuardianLinkModel.findOne({ tenantId, id: linkId }).lean();
    return stripDocOrNull(doc);
  }
  async findActiveGuardianLink(tenantId, guardianId, studentId) {
    const doc = await GuardianLinkModel.findOne({
      tenantId,
      guardianId,
      studentId,
      status: "Activated"
    }).lean();
    return stripDocOrNull(doc);
  }
  async createGuardianLink(link) {
    await GuardianLinkModel.create(link);
    return link;
  }
  async updateGuardianLink(tenantId, linkId, patch) {
    const doc = await GuardianLinkModel.findOneAndUpdate(
      { tenantId, id: linkId },
      { $set: patch },
      { new: true }
    ).lean();
    return stripDocOrNull(doc);
  }
  async listSessions(tenantId, filter) {
    const query = { tenantId };
    if (filter?.date) query.date = filter.date;
    if (filter?.classId) query.classId = filter.classId;
    if (filter?.status) query.status = filter.status;
    const docs = await AttendanceSessionModel.find(query).lean();
    return docs.map((d) => stripDoc(d));
  }
  async findSessionByClassAndDate(tenantId, classId, date) {
    const doc = await AttendanceSessionModel.findOne({ tenantId, classId, date }).lean();
    return stripDocOrNull(doc);
  }
  async findSessionByIdempotencyKey(tenantId, idempotencyKey) {
    const doc = await AttendanceSessionModel.findOne({ tenantId, idempotencyKey }).lean();
    return stripDocOrNull(doc);
  }
  async createSession(session) {
    await AttendanceSessionModel.create(session);
    return session;
  }
  async listRecords(tenantId, filter) {
    const query = { tenantId };
    if (filter?.date) query.date = filter.date;
    if (filter?.classId) query.classId = filter.classId;
    if (filter?.classIds) query.classId = { $in: filter.classIds };
    if (filter?.studentId) query.studentId = filter.studentId;
    const docs = await AttendanceRecordModel.find(query).lean();
    return docs.map((d) => stripDoc(d));
  }
  async findRecordById(tenantId, recordId) {
    const doc = await AttendanceRecordModel.findOne({ tenantId, id: recordId }).lean();
    return stripDocOrNull(doc);
  }
  async createRecords(records) {
    if (records.length > 0) {
      await AttendanceRecordModel.insertMany(records);
    }
    return records;
  }
  async updateRecordWithVersion(tenantId, recordId, expectedUpdatedAt, patch) {
    const filter = { tenantId, id: recordId };
    if (expectedUpdatedAt) {
      filter.updatedAt = expectedUpdatedAt;
    }
    const updated = await AttendanceRecordModel.findOneAndUpdate(
      filter,
      { $set: patch },
      { new: true }
    ).lean();
    if (updated) {
      return {
        record: stripDoc(updated),
        conflict: false
      };
    }
    const exists = await AttendanceRecordModel.countDocuments({ tenantId, id: recordId });
    return { record: null, conflict: exists > 0 };
  }
  async listNotificationsForRecipient(tenantId, recipientUserId) {
    const docs = await NotificationModel.find({ tenantId, recipientUserId }).sort({ createdAt: -1 }).lean();
    return docs.map((d) => stripDoc(d));
  }
  async findNotificationById(tenantId, notificationId, recipientUserId) {
    const doc = await NotificationModel.findOne({
      tenantId,
      id: notificationId,
      recipientUserId
    }).lean();
    return stripDocOrNull(doc);
  }
  async findDuplicateNotification(tenantId, recipientUserId, studentId, date, type) {
    const doc = await NotificationModel.findOne({
      tenantId,
      recipientUserId,
      studentId,
      date,
      type
    }).lean();
    return stripDocOrNull(doc);
  }
  async createNotification(notification) {
    await NotificationModel.create(notification);
    return notification;
  }
  async markNotificationRead(tenantId, notificationId, recipientUserId) {
    const doc = await NotificationModel.findOneAndUpdate(
      { tenantId, id: notificationId, recipientUserId },
      { $set: { read: true } },
      { new: true }
    ).lean();
    return stripDocOrNull(doc);
  }
  async markAllNotificationsRead(tenantId, recipientUserId) {
    await NotificationModel.updateMany(
      { tenantId, recipientUserId, read: false },
      { $set: { read: true } }
    );
  }
  async enqueueOutboxEvent(event) {
    await OutboxEventModel.create(event);
    return event;
  }
  async listPendingOutboxEvents(nowIso, limit = 25) {
    const docs = await OutboxEventModel.find({
      status: { $in: ["pending", "failed"] },
      nextAttemptAt: { $lte: nowIso }
    }).limit(limit).lean();
    return docs.map((d) => stripDoc(d));
  }
  async updateOutboxEvent(id, patch) {
    await OutboxEventModel.updateOne({ id }, { $set: patch });
  }
  async listAuditEvents(tenantId) {
    const docs = await AuditEventModel.find({ tenantId }).sort({ timestamp: -1 }).lean();
    return docs.map((d) => stripDoc(d));
  }
  async appendAuditEvent(event) {
    await AuditEventModel.create(event);
    return event;
  }
};

// backend/src/config/database.ts
var activeRepository = null;
async function connectDatabase() {
  if (activeRepository) return activeRepository;
  if (env.mongodbUri) {
    try {
      await mongoose2.connect(env.mongodbUri);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (/bad auth|authentication failed/i.test(msg)) {
        logger.error(
          "MongoDB authentication failed. Verify the Database Access username/password in MONGODB_URI/MONGO_URL, URL-encode special characters in the password, and remove any placeholder brackets or extra quotes."
        );
      }
      throw err;
    }
    const idempotencyIndexName = "tenantId_1_idempotencyKey_1";
    const indexes = await AttendanceSessionModel.collection.indexes().catch((err) => {
      if (err.code === 26) return [];
      throw err;
    });
    const idempotencyIndex = indexes.find((index) => index.name === idempotencyIndexName);
    const hasCorrectIdempotencyIndex = idempotencyIndex?.partialFilterExpression?.idempotencyKey?.$type === "string";
    if (!hasCorrectIdempotencyIndex) {
      if (idempotencyIndex) await AttendanceSessionModel.collection.dropIndex(idempotencyIndexName);
      await AttendanceSessionModel.collection.createIndex(
        { tenantId: 1, idempotencyKey: 1 },
        {
          name: idempotencyIndexName,
          unique: true,
          partialFilterExpression: { idempotencyKey: { $type: "string" } }
        }
      );
    }
    const mongoRepo = new MongoRepository();
    await mongoRepo.seedIfEmpty();
    activeRepository = mongoRepo;
    logger.info("Connected to MongoDB via Mongoose ODM");
    return activeRepository;
  }
  const jsonRepo = new JsonRepository();
  activeRepository = jsonRepo;
  logger.info("MONGODB_URI unset; initialized local JSON repository fallback");
  return activeRepository;
}
function getRepository() {
  if (!activeRepository) {
    activeRepository = new JsonRepository();
  }
  return activeRepository;
}

// backend/src/controllers/healthController.ts
function health(_req, res) {
  const repo = getRepository();
  res.json({
    ok: true,
    dbMode: repo.mode,
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
}

// backend/src/routes/adminRoutes.ts
import { Router } from "express";

// backend/src/services/adminService.ts
import crypto6 from "node:crypto";

// backend/src/utils/dates.ts
function formatTime12h(date, timeZone = "America/Los_Angeles") {
  return date.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone
  });
}
function isValidIsoDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function isWeekend(dateStr) {
  const d = /* @__PURE__ */ new Date(`${dateStr}T12:00:00Z`);
  const day = d.getUTCDay();
  return day === 0 || day === 6;
}
function validateAttendanceDate(dateStr, maxDate = env.schoolDateMax) {
  if (!isValidIsoDate(dateStr)) {
    return "Attendance date must be a valid YYYY-MM-DD date.";
  }
  if (dateStr > maxDate) {
    return "Attendance cannot be submitted for future dates.";
  }
  if (isWeekend(dateStr)) {
    return "Selected date is a school weekend/holiday. Select a scheduled school day.";
  }
  return null;
}
function calculateAttendanceRate(attended, eligible) {
  if (eligible <= 0) return 100;
  return Math.round(attended / eligible * 1e3) / 10;
}

// backend/src/utils/strings.ts
function initialsOf(name) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "SS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}
function formatShortClass(className) {
  return className.replace("Grade ", "").replace(" \u2014 Section ", "");
}

// backend/src/services/auditService.ts
import crypto4 from "node:crypto";
async function recordAudit(event) {
  const repo = getRepository();
  return repo.appendAuditEvent({
    id: `aud-${crypto4.randomUUID().slice(0, 8)}`,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    ...event
  });
}
async function listAuditEvents(tenantId) {
  return getRepository().listAuditEvents(tenantId);
}

// backend/src/services/authService.ts
import crypto5 from "node:crypto";
function sanitizeUser(user) {
  const { passwordHash: _ignored, ...safe } = user;
  return safe;
}
async function login(emailInput, password) {
  const repo = getRepository();
  const email = emailInput.trim().toLowerCase();
  const user = await repo.findUserByEmailGlobal(email);
  const fallbackTenantId = user?.tenantId || DEFAULT_TENANT_ID;
  if (!user || !verifyPassword(password, user.passwordHash)) {
    await recordAudit({
      tenantId: fallbackTenantId,
      action: "USER_LOGIN_FAILURE",
      actorId: user?.id || "anonymous",
      actorName: email,
      actorRole: user?.role || "unknown",
      targetType: "Session",
      targetId: email,
      summary: `Failed sign-in attempt for ${email}`
    });
    throw new AppError(401, "Invalid email or password.", ERROR_CODES.UNAUTHORIZED);
  }
  if (!user.active) {
    throw new AppError(
      403,
      "This account has been deactivated. Contact the school administrator.",
      ERROR_CODES.FORBIDDEN
    );
  }
  const safeUser = sanitizeUser(user);
  const token = signSessionToken(safeUser);
  const tenant = await repo.getTenant(user.tenantId);
  await recordAudit({
    tenantId: user.tenantId,
    action: "USER_LOGIN_SUCCESS",
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role === "admin" ? "Admin" : user.role === "teacher" ? "Teacher" : "Parent",
    targetType: "Session",
    targetId: user.id,
    summary: `${user.name} signed in to ${user.role} panel`
  });
  return { user: safeUser, token, tenant };
}
async function logout(claims) {
  if (!claims?.jti) return;
  const repo = getRepository();
  await repo.revokeToken({
    jti: claims.jti,
    tenantId: claims.tenantId,
    expiresAt: new Date(claims.exp).toISOString()
  });
}
async function getMe(user) {
  const tenant = await getRepository().getTenant(user.tenantId);
  return { user, tenant };
}
async function requestPasswordReset(emailInput) {
  const repo = getRepository();
  const email = emailInput.trim().toLowerCase();
  const user = await repo.findUserByEmailGlobal(email);
  if (user && user.active) {
    const rawToken = crypto5.randomBytes(32).toString("hex");
    const now = Date.now();
    await repo.createPasswordResetToken({
      id: `rst-${crypto5.randomUUID().slice(0, 8)}`,
      tenantId: user.tenantId,
      userId: user.id,
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(now + PASSWORD_RESET_TTL_MS).toISOString(),
      createdAt: new Date(now).toISOString()
    });
    await recordAudit({
      tenantId: user.tenantId,
      action: "PASSWORD_RESET_REQUESTED",
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      targetType: "User",
      targetId: user.id,
      summary: `Password reset link issued for ${user.email}`
    });
  }
  return {
    ok: true,
    message: "If an active account matches this email, a reset link has been sent."
  };
}
async function confirmPasswordReset(rawToken, newPassword) {
  const repo = getRepository();
  const tokenRecord = await repo.findValidPasswordResetToken(hashToken(rawToken));
  if (!tokenRecord) {
    throw new AppError(
      400,
      "Password reset token is invalid or has expired.",
      ERROR_CODES.BAD_REQUEST
    );
  }
  const user = await repo.findUserById(tokenRecord.tenantId, tokenRecord.userId);
  if (!user || !user.active) {
    throw new AppError(
      400,
      "Password reset token is invalid or account is inactive.",
      ERROR_CODES.BAD_REQUEST
    );
  }
  await repo.updateUser(user.tenantId, user.id, {
    passwordHash: hashPassword(newPassword)
  });
  await repo.markPasswordResetTokenUsed(tokenRecord.id, (/* @__PURE__ */ new Date()).toISOString());
  await recordAudit({
    tenantId: user.tenantId,
    action: "PASSWORD_RESET_COMPLETED",
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    targetType: "User",
    targetId: user.id,
    summary: `Password reset completed for ${user.email}`
  });
}

// backend/src/services/adminService.ts
async function getAdminDashboard(tenantId) {
  const repo = getRepository();
  const tenant = await repo.getTenant(tenantId);
  const today = tenant.schoolDate;
  const [activeClasses, activeStudents, todaySessions, todayRecords, activeLinks] = await Promise.all([
    repo.listClasses(tenantId, true),
    repo.listStudents(tenantId, { status: "Active" }),
    repo.listSessions(tenantId, { date: today, status: "Submitted" }),
    repo.listRecords(tenantId, { date: today }),
    repo.listGuardianLinks(tenantId, { status: "Activated" })
  ]);
  const submittedClassIds = new Set(todaySessions.map((s) => s.classId));
  const pendingRosters = activeClasses.filter((c) => !submittedClassIds.has(c.id)).length;
  const coveragePct = activeClasses.length > 0 ? Math.round(todaySessions.length / activeClasses.length * 1e3) / 10 : 0;
  const presentToday = todayRecords.filter(
    (r) => r.status === "Present" || r.status === "Late"
  ).length;
  const linkedStudentIds = new Set(activeLinks.map((l) => l.studentId));
  const unlinkedGuardians = activeStudents.filter((s) => !linkedStudentIds.has(s.id)).length;
  const classStatuses = activeClasses.map((cls) => {
    const sess = todaySessions.find((s) => s.classId === cls.id);
    const roster = activeStudents.filter((s) => s.classId === cls.id);
    const clsRecords = todayRecords.filter((r) => r.classId === cls.id);
    const presentCount = clsRecords.filter(
      (r) => r.status === "Present" || r.status === "Late"
    ).length;
    return {
      classId: cls.id,
      className: cls.name,
      sessionType: cls.sessionType,
      teacherName: cls.homeroomTeacherName,
      submitted: Boolean(sess),
      presentCount,
      totalCount: roster.length,
      submittedAt: sess?.submittedAt || "Pending",
      cutoffTime: cls.cutoffTime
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
      unlinkedGuardians
    },
    classStatuses
  };
}
async function getAdminClassRoster(tenantId, classId, dateQuery) {
  const repo = getRepository();
  const tenant = await repo.getTenant(tenantId);
  const date = dateQuery || tenant.schoolDate;
  const cls = await repo.findClassById(tenantId, classId);
  if (!cls) {
    throw new AppError(404, "Class not found.", ERROR_CODES.NOT_FOUND);
  }
  const [roster, session, records] = await Promise.all([
    repo.listStudents(tenantId, { classId, status: "Active" }),
    repo.findSessionByClassAndDate(tenantId, classId, date),
    repo.listRecords(tenantId, { classId, date })
  ]);
  return { classSection: cls, date, session: session || null, roster, records };
}
async function listAdminStudents(tenantId, filter) {
  const repo = getRepository();
  const [rawStudents, allLinks, classes] = await Promise.all([
    repo.listStudents(tenantId, {
      classId: filter?.classId && filter.classId !== "All" ? filter.classId : void 0,
      status: filter?.status
    }),
    repo.listGuardianLinks(tenantId),
    repo.listClasses(tenantId, true)
  ]);
  const searchLower = filter?.search?.trim().toLowerCase() || "";
  const filtered = searchLower ? rawStudents.filter(
    (s) => s.name.toLowerCase().includes(searchLower) || s.studentCode.toLowerCase().includes(searchLower)
  ) : rawStudents;
  const students = filtered.map((s) => {
    const links = allLinks.filter((l) => l.studentId === s.id && l.status !== "Revoked");
    const activated = links.filter((l) => l.status === "Activated");
    return {
      ...s,
      guardianDisplay: activated.length > 0 ? activated.map((l) => l.guardianName).join(", ") : links.length > 0 ? `Pending (${links[0].guardianName})` : null
    };
  });
  return { students, classes };
}
async function createAdminStudent(actor, input) {
  const repo = getRepository();
  const studentCode = input.studentCode.trim().toUpperCase();
  const name = input.name.trim();
  const classId = input.classId.trim();
  const duplicate = await repo.findStudentByCode(actor.tenantId, studentCode);
  if (duplicate) {
    throw new AppError(
      409,
      `Student ID ${studentCode} already exists in School Sync.`,
      ERROR_CODES.CONFLICT
    );
  }
  const cls = await repo.findClassById(actor.tenantId, classId);
  if (!cls) {
    throw new AppError(404, "Selected class was not found.", ERROR_CODES.NOT_FOUND);
  }
  const student = {
    id: `stu-${crypto6.randomUUID().slice(0, 6)}`,
    tenantId: actor.tenantId,
    studentCode,
    name,
    classId: cls.id,
    className: cls.name,
    status: "Active",
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  await repo.createStudent(student);
  await recordAudit({
    tenantId: actor.tenantId,
    action: "STUDENT_CREATED",
    actorId: actor.id,
    actorName: actor.name,
    actorRole: "Admin",
    targetType: "Student",
    targetId: student.studentCode,
    summary: `Created student ${student.name} (${student.studentCode}) in ${cls.name}`
  });
  return { student };
}
async function updateAdminStudent(actor, studentId, input) {
  const repo = getRepository();
  const existing = await repo.findStudentById(actor.tenantId, studentId);
  if (!existing) {
    throw new AppError(404, "Student record not found.", ERROR_CODES.NOT_FOUND);
  }
  const prevStatus = existing.status;
  const prevClass = existing.className;
  const patch = {};
  if (input.status === "Active" || input.status === "Inactive") {
    patch.status = input.status;
  }
  if (input.name) {
    patch.name = input.name.trim();
  }
  if (input.classId && input.classId !== existing.classId) {
    const cls = await repo.findClassById(actor.tenantId, input.classId);
    if (!cls) {
      throw new AppError(404, "Selected class not found.", ERROR_CODES.NOT_FOUND);
    }
    patch.classId = cls.id;
    patch.className = cls.name;
  }
  const updated = await repo.updateStudent(actor.tenantId, studentId, patch) ?? {
    ...existing,
    ...patch
  };
  await recordAudit({
    tenantId: actor.tenantId,
    action: "STUDENT_UPDATED",
    actorId: actor.id,
    actorName: actor.name,
    actorRole: "Admin",
    targetType: "Student",
    targetId: updated.studentCode,
    summary: `${updated.name} (${updated.studentCode}) updated (${prevStatus} \u2192 ${updated.status}, ${prevClass} \u2192 ${updated.className})`,
    before: `${prevStatus} \xB7 ${prevClass}`,
    after: `${updated.status} \xB7 ${updated.className}`
  });
  return { student: updated };
}
async function listAdminParents(tenantId) {
  const repo = getRepository();
  const [links, students] = await Promise.all([
    repo.listGuardianLinks(tenantId),
    repo.listStudents(tenantId, { status: "Active" })
  ]);
  return { links, students };
}
async function linkAdminParent(actor, input) {
  const repo = getRepository();
  const guardianName = input.guardianName.trim();
  const guardianEmail = input.guardianEmail.trim().toLowerCase();
  const studentId = input.studentId.trim();
  const relationship = (input.relationship || "Guardian").trim();
  const student = await repo.findStudentById(actor.tenantId, studentId);
  if (!student) {
    throw new AppError(404, "Selected student not found.", ERROR_CODES.NOT_FOUND);
  }
  let guardianUser = await repo.findUserByEmail(actor.tenantId, guardianEmail);
  if (guardianUser && guardianUser.role !== "parent") {
    throw new AppError(
      409,
      "This email belongs to a staff/admin account and cannot be linked as a parent.",
      ERROR_CODES.CONFLICT
    );
  }
  if (!guardianUser) {
    guardianUser = await repo.createUser({
      id: `usr-parent-${crypto6.randomUUID().slice(0, 6)}`,
      tenantId: actor.tenantId,
      email: guardianEmail,
      name: guardianName,
      initials: initialsOf(guardianName),
      role: "parent",
      subtitle: "1 linked student",
      active: true,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      passwordHash: hashPassword("schoolsync2026")
    });
  }
  const existingActive = await repo.findActiveGuardianLink(
    actor.tenantId,
    guardianUser.id,
    student.id
  );
  if (existingActive) {
    return { link: existingActive, idempotent: true };
  }
  const link = {
    id: `lnk-${crypto6.randomUUID().slice(0, 6)}`,
    tenantId: actor.tenantId,
    guardianId: guardianUser.id,
    guardianName: guardianUser.name,
    guardianEmail: guardianUser.email,
    studentId: student.id,
    studentCode: student.studentCode,
    studentName: student.name,
    className: student.className,
    relationship,
    status: "Activated",
    verifiedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  await repo.createGuardianLink(link);
  const activeLinks = await repo.listGuardianLinks(actor.tenantId, {
    guardianId: guardianUser.id,
    status: "Activated"
  });
  await repo.updateUser(actor.tenantId, guardianUser.id, {
    subtitle: `${activeLinks.length} linked student${activeLinks.length === 1 ? "" : "s"}`
  });
  await recordAudit({
    tenantId: actor.tenantId,
    action: "GUARDIAN_LINK_CREATED",
    actorId: actor.id,
    actorName: actor.name,
    actorRole: "Admin",
    targetType: "GuardianLink",
    targetId: link.id,
    summary: `${guardianUser.name} \u2194 ${student.name} (${student.className})`,
    reason: "Administrator verified guardian link"
  });
  return { link, idempotent: false };
}
async function updateAdminParentLink(actor, linkId, input) {
  const repo = getRepository();
  const link = await repo.findGuardianLinkById(actor.tenantId, linkId);
  if (!link) {
    throw new AppError(404, "Guardian link not found.", ERROR_CODES.NOT_FOUND);
  }
  let updated;
  if (input.action === "verify") {
    const verifiedAt = (/* @__PURE__ */ new Date()).toISOString();
    updated = await repo.updateGuardianLink(actor.tenantId, linkId, {
      status: "Activated",
      verifiedAt
    });
    await recordAudit({
      tenantId: actor.tenantId,
      action: "GUARDIAN_LINK_CREATED",
      actorId: actor.id,
      actorName: actor.name,
      actorRole: "Admin",
      targetType: "GuardianLink",
      targetId: link.id,
      summary: `Verified ${link.guardianName} \u2194 ${link.studentName}`,
      reason: "Guardian identity verified"
    });
  } else {
    updated = await repo.updateGuardianLink(actor.tenantId, linkId, {
      status: "Revoked"
    });
    await recordAudit({
      tenantId: actor.tenantId,
      action: "GUARDIAN_LINK_REVOKED",
      actorId: actor.id,
      actorName: actor.name,
      actorRole: "Admin",
      targetType: "GuardianLink",
      targetId: link.id,
      summary: `Revoked ${link.guardianName} \u2194 ${link.studentName}`,
      reason: (input.reason || "Link revoked by administrator").trim()
    });
  }
  const activeLinks = await repo.listGuardianLinks(actor.tenantId, {
    guardianId: link.guardianId,
    status: "Activated"
  });
  await repo.updateUser(actor.tenantId, link.guardianId, {
    subtitle: `${activeLinks.length} linked student${activeLinks.length === 1 ? "" : "s"}`
  });
  return { link: updated };
}
async function listAdminTeachers(tenantId) {
  const repo = getRepository();
  const [teacherUsers, classes] = await Promise.all([
    repo.listUsersByRole(tenantId, "teacher"),
    repo.listClasses(tenantId, false)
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
          subject: a.subject
        }))
      };
    })
  );
  return { teachers, classes: classes.filter((c) => c.active) };
}
async function createAdminTeacher(actor, input) {
  const repo = getRepository();
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const classId = input.classId.trim();
  const subject = (input.subject || "Homeroom").trim();
  const existing = await repo.findUserByEmailGlobal(email);
  if (existing) {
    throw new AppError(
      409,
      `An account with email ${email} already exists.`,
      ERROR_CODES.CONFLICT
    );
  }
  const cls = await repo.findClassById(actor.tenantId, classId);
  if (!cls) {
    throw new AppError(404, "Selected class not found.", ERROR_CODES.NOT_FOUND);
  }
  const teacher = await repo.createUser({
    id: `usr-teacher-${crypto6.randomUUID().slice(0, 6)}`,
    tenantId: actor.tenantId,
    email,
    name,
    initials: initialsOf(name),
    role: "teacher",
    subtitle: `${subject} \xB7 ${cls.name}`,
    active: true,
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    passwordHash: hashPassword("schoolsync2026")
  });
  await repo.createAssignment({
    id: `asg-${crypto6.randomUUID().slice(0, 6)}`,
    tenantId: actor.tenantId,
    teacherId: teacher.id,
    classId: cls.id,
    subject,
    isHomeroom: subject.toLowerCase().includes("homeroom"),
    scheduleTime: cls.cutoffTime,
    active: true
  });
  await recordAudit({
    tenantId: actor.tenantId,
    action: "TEACHER_PROVISIONED",
    actorId: actor.id,
    actorName: actor.name,
    actorRole: "Admin",
    targetType: "Teacher",
    targetId: teacher.id,
    summary: `Provisioned ${teacher.name} and assigned to ${cls.name} (${subject})`
  });
  return { teacher: sanitizeUser(teacher) };
}
async function updateAdminTeacher(actor, teacherId, input) {
  const repo = getRepository();
  const existing = await repo.findUserById(actor.tenantId, teacherId);
  if (!existing || existing.role !== "teacher") {
    throw new AppError(404, "Teacher account not found.", ERROR_CODES.NOT_FOUND);
  }
  let updated = existing;
  if (typeof input.active === "boolean") {
    updated = await repo.updateUser(actor.tenantId, teacherId, { active: input.active });
    await recordAudit({
      tenantId: actor.tenantId,
      action: "ACCOUNT_STATUS_CHANGED",
      actorId: actor.id,
      actorName: actor.name,
      actorRole: "Admin",
      targetType: "Teacher",
      targetId: updated.id,
      summary: `${updated.name} account ${updated.active ? "activated" : "deactivated"}`,
      before: String(!updated.active),
      after: String(updated.active)
    });
  }
  if (input.assignClassId) {
    const cls = await repo.findClassById(actor.tenantId, input.assignClassId);
    if (!cls) {
      throw new AppError(404, "Class not found.", ERROR_CODES.NOT_FOUND);
    }
    const subject = (input.subject || cls.sessionType).trim();
    const already = await repo.isTeacherAssignedToClass(actor.tenantId, updated.id, cls.id);
    if (!already) {
      await repo.createAssignment({
        id: `asg-${crypto6.randomUUID().slice(0, 6)}`,
        tenantId: actor.tenantId,
        teacherId: updated.id,
        classId: cls.id,
        subject,
        isHomeroom: subject.toLowerCase().includes("homeroom"),
        scheduleTime: cls.cutoffTime,
        active: true
      });
      await recordAudit({
        tenantId: actor.tenantId,
        action: "TEACHER_ASSIGNED",
        actorId: actor.id,
        actorName: actor.name,
        actorRole: "Admin",
        targetType: "TeacherAssignment",
        targetId: updated.id,
        summary: `Assigned ${updated.name} to ${cls.name} (${subject})`
      });
    }
  }
  return { teacher: sanitizeUser(updated) };
}
async function listAdminClasses(tenantId) {
  const repo = getRepository();
  const [classes, activeStudents, teacherUsers] = await Promise.all([
    repo.listClasses(tenantId, false),
    repo.listStudents(tenantId, { status: "Active" }),
    repo.listUsersByRole(tenantId, "teacher")
  ]);
  const classCards = classes.map((c) => ({
    ...c,
    studentCount: activeStudents.filter((s) => s.classId === c.id).length
  }));
  const teachers = teacherUsers.filter((u) => u.active).map(sanitizeUser);
  return { classes: classCards, teachers };
}
async function createAdminClass(actor, input) {
  const repo = getRepository();
  const tenant = await repo.getTenant(actor.tenantId);
  const name = input.name.trim();
  const homeroomTeacherName = input.homeroomTeacherName.trim();
  const sessionType = (input.sessionType || "Morning Homeroom").trim();
  const cutoffTime = (input.cutoffTime || "09:30 AM").trim();
  const duplicate = await repo.findClassByNameAndYear(
    actor.tenantId,
    name,
    tenant.academicYear
  );
  if (duplicate) {
    throw new AppError(
      409,
      `Class "${name}" already exists for ${tenant.academicYear}.`,
      ERROR_CODES.CONFLICT
    );
  }
  const matchedTeacher = await repo.findUserByNameAndRole(
    actor.tenantId,
    homeroomTeacherName,
    "teacher"
  );
  const cls = {
    id: `cls-${crypto6.randomUUID().slice(0, 6)}`,
    tenantId: actor.tenantId,
    name,
    sessionType,
    cutoffTime,
    academicYear: tenant.academicYear,
    active: true,
    homeroomTeacherId: matchedTeacher?.id || "unassigned",
    homeroomTeacherName: matchedTeacher?.name || homeroomTeacherName
  };
  await repo.createClass(cls);
  if (matchedTeacher) {
    await repo.createAssignment({
      id: `asg-${crypto6.randomUUID().slice(0, 6)}`,
      tenantId: actor.tenantId,
      teacherId: matchedTeacher.id,
      classId: cls.id,
      subject: sessionType,
      isHomeroom: true,
      scheduleTime: cutoffTime,
      active: true
    });
  }
  await recordAudit({
    tenantId: actor.tenantId,
    action: "CLASS_CREATED",
    actorId: actor.id,
    actorName: actor.name,
    actorRole: "Admin",
    targetType: "ClassSection",
    targetId: cls.id,
    summary: `Created ${cls.name} (${cls.academicYear}) \xB7 ${cls.homeroomTeacherName}`
  });
  return { classSection: { ...cls, studentCount: 0 } };
}
async function updateAdminClass(actor, classId, input) {
  const repo = getRepository();
  const cls = await repo.findClassById(actor.tenantId, classId);
  if (!cls) {
    throw new AppError(404, "Class not found.", ERROR_CODES.NOT_FOUND);
  }
  let updated = cls;
  if (typeof input.active === "boolean") {
    updated = await repo.updateClass(actor.tenantId, classId, { active: input.active });
    await recordAudit({
      tenantId: actor.tenantId,
      action: "CLASS_STATUS_CHANGED",
      actorId: actor.id,
      actorName: actor.name,
      actorRole: "Admin",
      targetType: "ClassSection",
      targetId: updated.id,
      summary: `${updated.name} marked ${updated.active ? "Active" : "Inactive"}`
    });
  }
  return { classSection: updated };
}
async function getAdminReports(tenantId, query) {
  const repo = getRepository();
  const classFilter = query.classId || "All";
  const range = query.range || "nov-dec";
  const [tenant, classes, allRecords] = await Promise.all([
    repo.getTenant(tenantId),
    repo.listClasses(tenantId, false),
    repo.listRecords(
      tenantId,
      classFilter !== "All" ? { classId: classFilter } : void 0
    )
  ]);
  const filteredRecords = allRecords.filter((r) => {
    if (range === "dec") return r.date.startsWith("2026-12");
    if (range === "nov") return r.date.startsWith("2026-11");
    return true;
  });
  const summaries = classes.filter((c) => classFilter === "All" || c.id === classFilter).map((cls) => {
    const recs = filteredRecords.filter((r) => r.classId === cls.id);
    const present = recs.filter((r) => r.status === "Present").length;
    const late = recs.filter((r) => r.status === "Late").length;
    const absent = recs.filter((r) => r.status === "Absent").length;
    const eligible = recs.length;
    const rate = eligible > 0 ? calculateAttendanceRate(present + late, eligible) : 0;
    return {
      classId: cls.id,
      className: cls.name,
      eligible,
      present,
      late,
      absent,
      rate
    };
  }).filter((s) => s.eligible > 0 || classFilter !== "All");
  const threshold = tenant.lowAttendanceThreshold;
  const studentMap = /* @__PURE__ */ new Map();
  for (const r of filteredRecords) {
    const entry = studentMap.get(r.studentId) || {
      studentId: r.studentId,
      studentCode: r.studentCode,
      studentName: r.studentName,
      className: r.className,
      present: 0,
      late: 0,
      absent: 0,
      eligible: 0
    };
    entry.eligible += 1;
    if (r.status === "Present") entry.present += 1;
    else if (r.status === "Late") entry.late += 1;
    else entry.absent += 1;
    studentMap.set(r.studentId, entry);
  }
  const belowThreshold = Array.from(studentMap.values()).map((s) => ({
    ...s,
    rate: calculateAttendanceRate(s.present + s.late, s.eligible)
  })).filter((s) => s.rate < threshold).sort((a, b) => a.rate - b.rate);
  return {
    threshold,
    classes: classes.filter((c) => c.active),
    summaries,
    belowThreshold,
    totalRecords: filteredRecords.length
  };
}
async function exportAdminReport(actor, input) {
  const repo = getRepository();
  const tenant = await repo.getTenant(actor.tenantId);
  const format = (input.format || "CSV").toUpperCase();
  const scopeLabel = input.scopeLabel || "All classes";
  const rangeLabel = input.rangeLabel || "Nov 1 \u2013 Dec 2, 2026";
  const recordCount = Number(input.recordCount || 0);
  await recordAudit({
    tenantId: actor.tenantId,
    action: "REPORT_EXPORTED",
    actorId: actor.id,
    actorName: actor.name,
    actorRole: "Admin",
    targetType: "Report",
    targetId: `${format.toLowerCase()}-${Date.now()}`,
    summary: `${scopeLabel} \xB7 ${rangeLabel} (${format} \xB7 ${recordCount} records)`
  });
  return {
    ok: true,
    generatedAt: `${tenant.schoolDate} ${formatTime12h(/* @__PURE__ */ new Date())} PST`
  };
}

// backend/src/controllers/adminController.ts
function actorOf(req) {
  return {
    id: req.authUser.id,
    name: req.authUser.name,
    tenantId: req.authUser.tenantId
  };
}
async function dashboard(req, res, next) {
  try {
    res.json(await getAdminDashboard(req.authUser.tenantId));
  } catch (err) {
    next(err);
  }
}
async function classRoster(req, res, next) {
  try {
    const date = typeof req.query.date === "string" ? req.query.date : void 0;
    res.json(
      await getAdminClassRoster(
        req.authUser.tenantId,
        String(req.params.classId),
        date
      )
    );
  } catch (err) {
    next(err);
  }
}
async function listStudents(req, res, next) {
  try {
    const search = typeof req.query.search === "string" ? req.query.search : void 0;
    const classId = typeof req.query.classId === "string" ? req.query.classId : void 0;
    const status = req.query.status === "Active" || req.query.status === "Inactive" ? req.query.status : void 0;
    res.json(
      await listAdminStudents(req.authUser.tenantId, {
        search,
        classId,
        status
      })
    );
  } catch (err) {
    next(err);
  }
}
async function createStudent(req, res, next) {
  try {
    const data = await createAdminStudent(actorOf(req), {
      studentCode: String(req.body.studentCode),
      name: String(req.body.name),
      classId: String(req.body.classId)
    });
    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
}
async function updateStudent(req, res, next) {
  try {
    const data = await updateAdminStudent(actorOf(req), String(req.params.id), {
      status: req.body?.status,
      name: req.body?.name,
      classId: req.body?.classId
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
}
async function listParents(req, res, next) {
  try {
    res.json(await listAdminParents(req.authUser.tenantId));
  } catch (err) {
    next(err);
  }
}
async function linkParent(req, res, next) {
  try {
    const result = await linkAdminParent(actorOf(req), {
      guardianName: String(req.body.guardianName),
      guardianEmail: String(req.body.guardianEmail),
      studentId: String(req.body.studentId),
      relationship: req.body?.relationship ? String(req.body.relationship) : void 0
    });
    if (result.idempotent) {
      res.json({ link: result.link, idempotent: true });
      return;
    }
    res.status(201).json({ link: result.link });
  } catch (err) {
    next(err);
  }
}
async function updateParentLink(req, res, next) {
  try {
    const data = await updateAdminParentLink(
      actorOf(req),
      String(req.params.id),
      {
        action: req.body.action,
        reason: req.body?.reason ? String(req.body.reason) : void 0
      }
    );
    res.json(data);
  } catch (err) {
    next(err);
  }
}
async function listTeachers(req, res, next) {
  try {
    res.json(await listAdminTeachers(req.authUser.tenantId));
  } catch (err) {
    next(err);
  }
}
async function createTeacher(req, res, next) {
  try {
    const data = await createAdminTeacher(actorOf(req), {
      name: String(req.body.name),
      email: String(req.body.email),
      classId: String(req.body.classId),
      subject: req.body?.subject ? String(req.body.subject) : void 0
    });
    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
}
async function updateTeacher(req, res, next) {
  try {
    const data = await updateAdminTeacher(actorOf(req), String(req.params.id), {
      active: req.body?.active,
      assignClassId: req.body?.assignClassId ? String(req.body.assignClassId) : void 0,
      subject: req.body?.subject ? String(req.body.subject) : void 0
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
}
async function listClasses(req, res, next) {
  try {
    res.json(await listAdminClasses(req.authUser.tenantId));
  } catch (err) {
    next(err);
  }
}
async function createClass(req, res, next) {
  try {
    const data = await createAdminClass(actorOf(req), {
      name: String(req.body.name),
      homeroomTeacherName: String(req.body.homeroomTeacherName),
      sessionType: req.body?.sessionType ? String(req.body.sessionType) : void 0,
      cutoffTime: req.body?.cutoffTime ? String(req.body.cutoffTime) : void 0
    });
    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
}
async function updateClass(req, res, next) {
  try {
    const data = await updateAdminClass(actorOf(req), String(req.params.id), {
      active: req.body?.active
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
}
async function reports(req, res, next) {
  try {
    res.json(
      await getAdminReports(req.authUser.tenantId, {
        classId: typeof req.query.classId === "string" ? req.query.classId : void 0,
        range: typeof req.query.range === "string" ? req.query.range : void 0
      })
    );
  } catch (err) {
    next(err);
  }
}
async function exportReport(req, res, next) {
  try {
    res.json(
      await exportAdminReport(actorOf(req), {
        format: req.body?.format,
        scopeLabel: req.body?.scopeLabel,
        rangeLabel: req.body?.rangeLabel,
        recordCount: req.body?.recordCount
      })
    );
  } catch (err) {
    next(err);
  }
}
async function audit(req, res, next) {
  try {
    const events = await listAuditEvents(req.authUser.tenantId);
    res.json({ events });
  } catch (err) {
    next(err);
  }
}

// backend/src/middlewares/auth.ts
function parseCookieHeader(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}
function extractTokenFromRequest(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}
async function requireAuth(req, _res, next) {
  try {
    const token = extractTokenFromRequest(req);
    if (!token) {
      throw new AppError(
        401,
        "Authentication required. Please sign in.",
        ERROR_CODES.UNAUTHORIZED
      );
    }
    const claims = verifySignedToken(token);
    if (!claims) {
      throw new AppError(
        401,
        "Your session has expired. Please sign in again.",
        ERROR_CODES.UNAUTHORIZED
      );
    }
    const repo = getRepository();
    const revoked = await repo.isTokenRevoked(claims.jti);
    if (revoked) {
      throw new AppError(
        401,
        "Your session has expired. Please sign in again.",
        ERROR_CODES.UNAUTHORIZED
      );
    }
    const user = await repo.findUserById(claims.tenantId, claims.sub);
    if (!user || !user.active) {
      throw new AppError(401, "Account is inactive or unavailable.", ERROR_CODES.UNAUTHORIZED);
    }
    req.authUser = sanitizeUser(user);
    req.sessionClaims = claims;
    next();
  } catch (err) {
    next(err);
  }
}
function requireRole(...roles) {
  return async (req, _res, next) => {
    try {
      if (!req.authUser) {
        throw new AppError(401, "Authentication required.", ERROR_CODES.UNAUTHORIZED);
      }
      if (!roles.includes(req.authUser.role)) {
        await recordAudit({
          tenantId: req.authUser.tenantId,
          action: "AUTHORIZATION_DENIED",
          actorId: req.authUser.id,
          actorName: req.authUser.name,
          actorRole: req.authUser.role,
          targetType: "Route",
          targetId: req.path,
          summary: `Blocked ${req.authUser.role} access to ${req.method} ${req.path}`
        });
        throw new AppError(
          403,
          "Access denied for your account role.",
          ERROR_CODES.FORBIDDEN
        );
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

// backend/src/middlewares/validate.ts
function validateRequest(validator) {
  return (req, _res, next) => {
    const errors = validator(req);
    if (errors.length > 0) {
      next(new AppError(400, errors[0].message, ERROR_CODES.VALIDATION_ERROR, errors));
      return;
    }
    next();
  };
}

// backend/src/validators/index.ts
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function str(val) {
  return typeof val === "string" ? val.trim() : "";
}
function validateLogin(req) {
  const email = str(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const errors = [];
  if (!email || !EMAIL_RE.test(email)) {
    errors.push({ field: "email", message: "Email address and password are required." });
  }
  if (!password || password.length > 128) {
    errors.push({ field: "password", message: "Email address and password are required." });
  }
  return errors;
}
function validateResetRequest(req) {
  const email = str(req.body?.email).toLowerCase();
  if (!email || !EMAIL_RE.test(email)) {
    return [{ field: "email", message: "Please provide a valid email address." }];
  }
  return [];
}
function validateResetConfirm(req) {
  const token = str(req.body?.token);
  const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
  const errors = [];
  if (!token) {
    errors.push({ field: "token", message: "Reset token is required." });
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    errors.push({ field: "newPassword", message: "New password must be between 8 and 128 characters." });
  }
  return errors;
}
function validateCreateStudent(req) {
  const studentCode = str(req.body?.studentCode);
  const name = str(req.body?.name);
  const classId = str(req.body?.classId);
  if (!studentCode || !name || !classId) {
    return [{ field: "studentCode", message: "Student ID, full name, and assigned class are required." }];
  }
  const errors = [];
  if (studentCode.length > 32 || !/^[A-Za-z0-9-]+$/.test(studentCode)) {
    errors.push({ field: "studentCode", message: "Student ID must use 1\u201332 alphanumeric or hyphen characters." });
  }
  if (name.length < 2 || name.length > 100) {
    errors.push({ field: "name", message: "Student full name must be between 2 and 100 characters." });
  }
  return errors;
}
function validateUpdateStudent(req) {
  const errors = [];
  if (req.body?.status !== void 0 && req.body.status !== "Active" && req.body.status !== "Inactive") {
    errors.push({ field: "status", message: "Status must be Active or Inactive." });
  }
  if (req.body?.name !== void 0) {
    const name = str(req.body.name);
    if (name.length < 2 || name.length > 100) {
      errors.push({ field: "name", message: "Student full name must be between 2 and 100 characters." });
    }
  }
  return errors;
}
function validateLinkParent(req) {
  const guardianName = str(req.body?.guardianName);
  const guardianEmail = str(req.body?.guardianEmail).toLowerCase();
  const studentId = str(req.body?.studentId);
  if (!guardianName || !guardianEmail || !studentId) {
    return [{ field: "guardianEmail", message: "Guardian name, email, and student selection are required." }];
  }
  const errors = [];
  if (!EMAIL_RE.test(guardianEmail)) {
    errors.push({ field: "guardianEmail", message: "Please provide a valid guardian email address." });
  }
  if (guardianName.length < 2 || guardianName.length > 100) {
    errors.push({ field: "guardianName", message: "Guardian name must be between 2 and 100 characters." });
  }
  return errors;
}
function validateUpdateParentLink(req) {
  const action = req.body?.action;
  if (action !== "verify" && action !== "revoke") {
    return [{ field: "action", message: "Invalid link action." }];
  }
  return [];
}
function validateCreateTeacher(req) {
  const name = str(req.body?.name);
  const email = str(req.body?.email).toLowerCase();
  const classId = str(req.body?.classId);
  if (!name || !email || !classId) {
    return [{ field: "email", message: "Teacher name, email, and class assignment are required." }];
  }
  const errors = [];
  if (!EMAIL_RE.test(email)) {
    errors.push({ field: "email", message: "Please provide a valid teacher email address." });
  }
  if (name.length < 2 || name.length > 100) {
    errors.push({ field: "name", message: "Teacher name must be between 2 and 100 characters." });
  }
  return errors;
}
function validateUpdateTeacher(req) {
  const errors = [];
  if (req.body?.active !== void 0 && typeof req.body.active !== "boolean") {
    errors.push({ field: "active", message: "active must be a boolean." });
  }
  return errors;
}
function validateCreateClass(req) {
  const name = str(req.body?.name);
  const homeroomTeacherName = str(req.body?.homeroomTeacherName);
  if (!name || !homeroomTeacherName) {
    return [{ field: "name", message: "Class name and homeroom teacher are required." }];
  }
  if (name.length < 2 || name.length > 80) {
    return [{ field: "name", message: "Class name must be between 2 and 80 characters." }];
  }
  return [];
}
function validateUpdateClass(req) {
  if (req.body?.active !== void 0 && typeof req.body.active !== "boolean") {
    return [{ field: "active", message: "active must be a boolean." }];
  }
  return [];
}
function validateSubmitAttendance(req) {
  const classId = str(req.body?.classId);
  const date = str(req.body?.date);
  if (!classId || !date) {
    return [{ field: "classId", message: "Class and attendance date are required." }];
  }
  if (!isValidIsoDate(date)) {
    return [{ field: "date", message: "Attendance date must be in YYYY-MM-DD format." }];
  }
  if (!Array.isArray(req.body?.entries)) {
    return [{ field: "entries", message: "Attendance entries must be an array." }];
  }
  for (const item of req.body.entries) {
    if (!item || typeof item.studentId !== "string" || !ATTENDANCE_STATUSES.includes(item.status)) {
      return [{ field: "entries", message: "Each attendance entry must include a studentId and valid status." }];
    }
  }
  return [];
}
function validateCorrectAttendance(req) {
  const status = req.body?.status;
  const reason = str(req.body?.reason);
  if (!ATTENDANCE_STATUSES.includes(status)) {
    return [{ field: "status", message: "Valid status (Present, Late, or Absent) is required." }];
  }
  if (reason.length < 3 || reason.length > 300) {
    return [{ field: "reason", message: "A clear reason for the correction is required." }];
  }
  return [];
}

// backend/src/routes/adminRoutes.ts
var router = Router();
router.use(requireAuth, requireRole("admin"));
router.get("/dashboard", dashboard);
router.get("/class-roster/:classId", classRoster);
router.get("/students", listStudents);
router.post("/students", validateRequest(validateCreateStudent), createStudent);
router.patch("/students/:id", validateRequest(validateUpdateStudent), updateStudent);
router.get("/parents", listParents);
router.post("/parents/link", validateRequest(validateLinkParent), linkParent);
router.patch(
  "/parents/link/:id",
  validateRequest(validateUpdateParentLink),
  updateParentLink
);
router.get("/teachers", listTeachers);
router.post("/teachers", validateRequest(validateCreateTeacher), createTeacher);
router.patch("/teachers/:id", validateRequest(validateUpdateTeacher), updateTeacher);
router.get("/classes", listClasses);
router.post("/classes", validateRequest(validateCreateClass), createClass);
router.patch("/classes/:id", validateRequest(validateUpdateClass), updateClass);
router.get("/reports", reports);
router.post("/reports/export", exportReport);
router.get("/audit", audit);
var adminRoutes_default = router;

// backend/src/routes/authRoutes.ts
import { Router as Router2 } from "express";

// backend/src/controllers/authController.ts
async function login2(req, res, next) {
  try {
    const result = await login(String(req.body.email), String(req.body.password));
    res.cookie(SESSION_COOKIE_NAME, result.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.nodeEnv === "production",
      path: "/",
      maxAge: SESSION_TTL_MS
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}
async function logout2(req, res, next) {
  try {
    await logout(req.sessionClaims);
    res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}
async function me(req, res, next) {
  try {
    const data = await getMe(req.authUser);
    res.json(data);
  } catch (err) {
    next(err);
  }
}
async function resetRequest(req, res, next) {
  try {
    const result = await requestPasswordReset(String(req.body.email));
    res.json({ ok: result.ok, message: result.message });
  } catch (err) {
    next(err);
  }
}
async function resetConfirm(req, res, next) {
  try {
    await confirmPasswordReset(
      String(req.body.token),
      String(req.body.newPassword)
    );
    res.json({ ok: true, message: "Your password has been updated. You may now sign in." });
  } catch (err) {
    next(err);
  }
}

// backend/src/middlewares/rateLimit.ts
function createRateLimiter(options) {
  const buckets = /* @__PURE__ */ new Map();
  const middleware = (req, _res, next) => {
    const key = req.ip || "unknown";
    const now = Date.now();
    const existing = buckets.get(key);
    if (!existing || now > existing.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }
    if (existing.count >= options.maxRequests) {
      next(new AppError(429, options.message, ERROR_CODES.RATE_LIMITED));
      return;
    }
    existing.count += 1;
    next();
  };
  return Object.assign(middleware, {
    reset: () => buckets.clear()
  });
}
var authRateLimiter = createRateLimiter({
  maxRequests: 25,
  windowMs: 6e4,
  message: "Too many login attempts. Please wait a minute and try again."
});

// backend/src/routes/authRoutes.ts
var router2 = Router2();
router2.post("/login", authRateLimiter, validateRequest(validateLogin), login2);
router2.post("/logout", requireAuth, logout2);
router2.get("/me", requireAuth, me);
router2.post(
  "/reset-request",
  authRateLimiter,
  validateRequest(validateResetRequest),
  resetRequest
);
router2.post(
  "/reset-confirm",
  authRateLimiter,
  validateRequest(validateResetConfirm),
  resetConfirm
);
var authRoutes_default = router2;

// backend/src/routes/parentRoutes.ts
import { Router as Router3 } from "express";

// backend/src/services/parentService.ts
async function getActiveLinkedStudents(tenantId, parentId) {
  const repo = getRepository();
  const activeLinks = await repo.listGuardianLinks(tenantId, {
    guardianId: parentId,
    status: "Activated"
  });
  const students = await Promise.all(
    activeLinks.map((l) => repo.findStudentById(tenantId, l.studentId))
  );
  return {
    activeLinks,
    linkedStudents: students.filter((s) => Boolean(s))
  };
}
async function getParentOverview(user, query) {
  const repo = getRepository();
  const tenant = await repo.getTenant(user.tenantId);
  const today = tenant.schoolDate;
  const { activeLinks, linkedStudents } = await getActiveLinkedStudents(
    user.tenantId,
    user.id
  );
  const requestedStudentId = query.studentId || linkedStudents[0]?.id;
  if (requestedStudentId && !linkedStudents.some((s) => s.id === requestedStudentId)) {
    throw new AppError(
      403,
      "You do not have access to this student record.",
      ERROR_CODES.FORBIDDEN
    );
  }
  const selectedStudent = linkedStudents.find((s) => s.id === requestedStudentId) || null;
  const allRecipientNotifications = await repo.listNotificationsForRecipient(
    user.tenantId,
    user.id
  );
  const activeStudentIdSet = new Set(activeLinks.map((l) => l.studentId));
  const childNotifications = allRecipientNotifications.filter(
    (n) => activeStudentIdSet.has(n.studentId)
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
      unreadNotificationsCount
    };
  }
  const [rawRecords, todaySess, cls] = await Promise.all([
    repo.listRecords(user.tenantId, { studentId: selectedStudent.id }),
    repo.findSessionByClassAndDate(user.tenantId, selectedStudent.classId, today),
    repo.findClassById(user.tenantId, selectedStudent.classId)
  ]);
  const studentRecords = rawRecords.sort((a, b) => b.date.localeCompare(a.date));
  const todayRec = studentRecords.find((r) => r.date === today) || null;
  const monthFilter = query.month || "nov-dec";
  const monthRecords = studentRecords.filter((r) => {
    if (monthFilter === "oct") return r.date.startsWith("2026-10");
    return r.date.startsWith("2026-11") || r.date.startsWith("2026-12");
  });
  const presentDays = monthRecords.filter((r) => r.status === "Present").length;
  const lateDays = monthRecords.filter((r) => r.status === "Late").length;
  const absentDays = monthRecords.filter((r) => r.status === "Absent").length;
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
      shortClass: formatShortClass(s.className)
    })),
    selectedStudent: {
      id: selectedStudent.id,
      name: selectedStudent.name,
      studentCode: selectedStudent.studentCode,
      className: selectedStudent.className,
      shortClass
    },
    todayStatus: todayRec ? {
      status: todayRec.status,
      subtitle: `${todayRec.sessionName} \xB7 ${todaySess?.submittedAt || "08:45 AM"}`
    } : {
      status: "Not yet submitted",
      subtitle: `Grade ${shortClass} \xB7 Cutoff ${cls?.cutoffTime || tenant.cutoffTime}`
    },
    summary: {
      monthlyRate,
      attendedDays: presentDays + lateDays,
      eligibleDays,
      lateArrivals: lateDays,
      absences: absentDays
    },
    history: monthRecords,
    notifications: childNotifications,
    unreadNotificationsCount
  };
}
async function listParentNotifications(user) {
  const repo = getRepository();
  const [activeLinks, allNotifications] = await Promise.all([
    repo.listGuardianLinks(user.tenantId, {
      guardianId: user.id,
      status: "Activated"
    }),
    repo.listNotificationsForRecipient(user.tenantId, user.id)
  ]);
  const activeStudentIds = new Set(activeLinks.map((l) => l.studentId));
  const notifications2 = allNotifications.filter((n) => activeStudentIds.has(n.studentId));
  return {
    notifications: notifications2,
    unreadCount: notifications2.filter((n) => !n.read).length
  };
}
async function markParentNotificationRead(user, notificationId) {
  const updated = await getRepository().markNotificationRead(
    user.tenantId,
    notificationId,
    user.id
  );
  if (!updated) {
    throw new AppError(404, "Notification not found.", ERROR_CODES.NOT_FOUND);
  }
  return { notification: updated };
}
async function markAllParentNotificationsRead(user) {
  await getRepository().markAllNotificationsRead(user.tenantId, user.id);
  return { ok: true };
}

// backend/src/controllers/parentController.ts
async function overview(req, res, next) {
  try {
    res.json(
      await getParentOverview(req.authUser, {
        studentId: typeof req.query.studentId === "string" ? req.query.studentId : void 0,
        month: typeof req.query.month === "string" ? req.query.month : void 0
      })
    );
  } catch (err) {
    next(err);
  }
}
async function notifications(req, res, next) {
  try {
    res.json(await listParentNotifications(req.authUser));
  } catch (err) {
    next(err);
  }
}
async function markNotificationRead(req, res, next) {
  try {
    res.json(
      await markParentNotificationRead(req.authUser, String(req.params.id))
    );
  } catch (err) {
    next(err);
  }
}
async function markAllNotificationsRead(req, res, next) {
  try {
    res.json(await markAllParentNotificationsRead(req.authUser));
  } catch (err) {
    next(err);
  }
}

// backend/src/routes/parentRoutes.ts
var router3 = Router3();
router3.use(requireAuth, requireRole("parent"));
router3.get("/overview", overview);
router3.get("/notifications", notifications);
router3.patch("/notifications/:id/read", markNotificationRead);
router3.post("/notifications/read-all", markAllNotificationsRead);
var parentRoutes_default = router3;

// backend/src/routes/teacherRoutes.ts
import { Router as Router4 } from "express";

// backend/src/jobs/outboxWorker.ts
import crypto7 from "node:crypto";
async function enqueueAttendanceNotification(params) {
  if (params.status !== "Absent" && !params.isCorrection) return;
  const repo = getRepository();
  const eventType = params.isCorrection ? "CORRECTION_UPDATE" : "ABSENCE_ALERT";
  await repo.enqueueOutboxEvent({
    id: `out-${crypto7.randomUUID().slice(0, 8)}`,
    tenantId: params.tenantId,
    eventType,
    payload: {
      studentId: params.studentId,
      classId: params.classId,
      date: params.date,
      status: params.status,
      isCorrection: params.isCorrection
    },
    status: "pending",
    attempts: 0,
    nextAttemptAt: (/* @__PURE__ */ new Date()).toISOString(),
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  });
}
async function processOutboxEvent(event) {
  const repo = getRepository();
  const { tenantId, eventType, payload } = event;
  const student = await repo.findStudentById(tenantId, payload.studentId);
  const cls = await repo.findClassById(tenantId, payload.classId);
  if (!student || !cls) {
    await repo.updateOutboxEvent(event.id, {
      status: "dead_letter",
      attempts: event.attempts + 1,
      lastError: "Student or class record not found."
    });
    return;
  }
  const activeLinks = await repo.listGuardianLinks(tenantId, {
    studentId: student.id,
    status: "Activated"
  });
  const shortClass = formatShortClass(cls.name);
  for (const link of activeLinks) {
    if (!payload.isCorrection) {
      const existing = await repo.findDuplicateNotification(
        tenantId,
        link.guardianId,
        student.id,
        payload.date,
        eventType
      );
      if (existing) continue;
    }
    const notification = {
      id: `not-${crypto7.randomUUID().slice(0, 8)}`,
      tenantId,
      recipientUserId: link.guardianId,
      studentId: student.id,
      studentName: student.name,
      className: cls.name,
      date: payload.date,
      title: payload.isCorrection ? "Attendance updated" : "Absence alert",
      message: payload.isCorrection ? `${student.name}'s attendance for Grade ${shortClass} ${cls.sessionType} on ${payload.date} was updated to ${payload.status}.` : `${student.name} was marked Absent for Grade ${shortClass} ${cls.sessionType}.`,
      guidance: payload.isCorrection ? "Review your child\u2019s updated attendance history for confirmation." : "Contact the school office if this absence was unplanned.",
      type: eventType,
      read: false,
      deliveryStatus: "Delivered",
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    await repo.createNotification(notification);
  }
  await repo.updateOutboxEvent(event.id, {
    status: "processed",
    attempts: event.attempts + 1,
    processedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
}
async function processPendingOutboxEvents() {
  const repo = getRepository();
  const pending = await repo.listPendingOutboxEvents((/* @__PURE__ */ new Date()).toISOString(), 25);
  let processed = 0;
  for (const event of pending) {
    try {
      await processOutboxEvent(event);
      processed += 1;
    } catch (err) {
      const nextAttempts = event.attempts + 1;
      const isDead = nextAttempts >= OUTBOX_MAX_ATTEMPTS;
      const backoffMs = Math.min(6e4, 1e3 * 2 ** nextAttempts);
      await repo.updateOutboxEvent(event.id, {
        status: isDead ? "dead_letter" : "failed",
        attempts: nextAttempts,
        nextAttemptAt: new Date(Date.now() + backoffMs).toISOString(),
        lastError: err instanceof Error ? err.message : "Outbox delivery failed"
      });
      logger.warn("Outbox event processing failed", {
        eventId: event.id,
        tenantId: event.tenantId,
        attempts: nextAttempts,
        deadLetter: isDead
      });
    }
  }
  return processed;
}

// backend/src/services/teacherService.ts
async function getPermittedAssignments(user) {
  const repo = getRepository();
  if (user.role === "admin") {
    const activeClasses = await repo.listClasses(user.tenantId, true);
    return activeClasses.map((c) => ({
      classId: c.id,
      subject: c.sessionType,
      scheduleTime: c.cutoffTime
    }));
  }
  const assignments = await repo.listAssignmentsByTeacher(user.tenantId, user.id, true);
  return assignments.map((a) => ({
    classId: a.classId,
    subject: a.subject,
    scheduleTime: a.scheduleTime
  }));
}
async function assertTeacherCanAccessClass(user, classId) {
  if (user.role === "admin") return;
  const assigned = await getRepository().isTeacherAssignedToClass(
    user.tenantId,
    user.id,
    classId
  );
  if (!assigned) {
    throw new AppError(403, "You are not assigned to this class.", ERROR_CODES.FORBIDDEN);
  }
}
async function listTeacherClasses(user) {
  const repo = getRepository();
  const tenant = await repo.getTenant(user.tenantId);
  const today = tenant.schoolDate;
  const [assignments, allClasses, activeStudents, todaySessions, todayRecords] = await Promise.all([
    getPermittedAssignments(user),
    repo.listClasses(user.tenantId, true),
    repo.listStudents(user.tenantId, { status: "Active" }),
    repo.listSessions(user.tenantId, { date: today }),
    repo.listRecords(user.tenantId, { date: today })
  ]);
  const classMap = new Map(allClasses.map((c) => [c.id, c]));
  const classes = assignments.map((asg) => {
    const cls = classMap.get(asg.classId);
    if (!cls) return null;
    const roster = activeStudents.filter((s) => s.classId === cls.id);
    const session = todaySessions.find((s) => s.classId === cls.id);
    const recs = todayRecords.filter((r) => r.classId === cls.id);
    return {
      classId: cls.id,
      className: cls.name,
      subject: asg.subject,
      scheduleTime: asg.scheduleTime,
      studentCount: roster.length,
      submitted: session?.status === "Submitted",
      submittedAt: session?.submittedAt || null,
      counts: {
        present: recs.filter((r) => r.status === "Present").length,
        late: recs.filter((r) => r.status === "Late").length,
        absent: recs.filter((r) => r.status === "Absent").length
      }
    };
  }).filter(Boolean);
  return { date: today, cutoffTime: tenant.cutoffTime, classes };
}
async function getTeacherRoster(user, classId, dateQuery) {
  const repo = getRepository();
  if (!classId) {
    throw new AppError(400, "classId is required.", ERROR_CODES.BAD_REQUEST);
  }
  await assertTeacherCanAccessClass(user, classId);
  const tenant = await repo.getTenant(user.tenantId);
  const date = dateQuery || tenant.schoolDate;
  const cls = await repo.findClassById(user.tenantId, classId);
  if (!cls) {
    throw new AppError(404, "Class not found.", ERROR_CODES.NOT_FOUND);
  }
  const calendarError = validateAttendanceDate(date);
  const [rosterStudents, existingSession, existingRecords] = await Promise.all([
    repo.listStudents(user.tenantId, { classId, status: "Active" }),
    repo.findSessionByClassAndDate(user.tenantId, classId, date),
    repo.listRecords(user.tenantId, { classId, date })
  ]);
  const roster = await Promise.all(
    rosterStudents.map(async (stu) => {
      const stuAllRecs = await repo.listRecords(user.tenantId, { studentId: stu.id });
      const attended = stuAllRecs.filter(
        (r) => r.status === "Present" || r.status === "Late"
      ).length;
      const termRate = calculateAttendanceRate(attended, stuAllRecs.length);
      const rec = existingRecords.find((r) => r.studentId === stu.id);
      return {
        studentId: stu.id,
        studentCode: stu.studentCode,
        name: stu.name,
        termRate,
        status: rec?.status || null,
        recordId: rec?.id || null
      };
    })
  );
  return {
    classSection: cls,
    date,
    calendarError,
    submitted: existingSession?.status === "Submitted",
    session: existingSession || null,
    roster
  };
}
async function submitTeacherAttendance(user, input) {
  const repo = getRepository();
  const { classId, date, idempotencyKey, entries } = input;
  const calendarError = validateAttendanceDate(date);
  if (calendarError) {
    const detailed = calendarError.includes("future") ? "Attendance cannot be submitted for a future date under school calendar policy." : "Attendance cannot be submitted on weekends or school holidays.";
    throw new AppError(400, detailed, ERROR_CODES.BAD_REQUEST);
  }
  if (user.role === "teacher") {
    const isAssigned = await repo.isTeacherAssignedToClass(user.tenantId, user.id, classId);
    if (!isAssigned) {
      throw new AppError(
        403,
        "You are not authorized to submit attendance for this class.",
        ERROR_CODES.FORBIDDEN
      );
    }
  }
  const cls = await repo.findClassById(user.tenantId, classId);
  if (!cls) {
    throw new AppError(404, "Class not found.", ERROR_CODES.NOT_FOUND);
  }
  if (idempotencyKey) {
    const idemSession = await repo.findSessionByIdempotencyKey(user.tenantId, idempotencyKey);
    if (idemSession) {
      const existingRecs = await repo.listRecords(user.tenantId, {
        classId: idemSession.classId,
        date: idemSession.date
      });
      return { session: idemSession, savedCount: existingRecs.length, idempotent: true };
    }
  }
  const existingSession = await repo.findSessionByClassAndDate(user.tenantId, classId, date);
  if (existingSession && existingSession.status === "Submitted") {
    throw new AppError(
      409,
      `Attendance for ${cls.name} on ${date} has already been submitted. Use Attendance history to submit an audited correction.`,
      ERROR_CODES.CONFLICT
    );
  }
  const activeStudents = await repo.listStudents(user.tenantId, { classId, status: "Active" });
  if (activeStudents.length === 0) {
    throw new AppError(
      400,
      "No active students are enrolled in this class.",
      ERROR_CODES.BAD_REQUEST
    );
  }
  const entryMap = /* @__PURE__ */ new Map();
  for (const item of entries) {
    entryMap.set(item.studentId, item.status);
  }
  const missingStudents = activeStudents.filter((s) => !entryMap.has(s.id));
  if (missingStudents.length > 0) {
    throw new AppError(
      400,
      `Please mark a status for every student before submitting (${missingStudents.map((s) => s.name).join(", ")}).`,
      ERROR_CODES.VALIDATION_ERROR
    );
  }
  const now = /* @__PURE__ */ new Date();
  const submittedAt = formatTime12h(now);
  const sessionId = `sess-${cls.id}-${date}`;
  const session = await repo.createSession({
    id: sessionId,
    tenantId: user.tenantId,
    classId: cls.id,
    className: cls.name,
    date,
    sessionName: cls.sessionType,
    teacherId: user.id,
    teacherName: user.name,
    status: "Submitted",
    submittedAt,
    version: 1,
    idempotencyKey: idempotencyKey || void 0
  });
  let presentCount = 0;
  let lateCount = 0;
  let absentCount = 0;
  const newRecords = activeStudents.map((stu) => {
    const status = entryMap.get(stu.id);
    if (status === "Present") presentCount += 1;
    else if (status === "Late") lateCount += 1;
    else absentCount += 1;
    return {
      id: `rec-${sessionId}-${stu.id}`,
      tenantId: user.tenantId,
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
      correctionCount: 0
    };
  });
  await repo.createRecords(newRecords);
  await recordAudit({
    tenantId: user.tenantId,
    action: "ATTENDANCE_SUBMITTED",
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role === "admin" ? "Admin" : "Teacher",
    targetType: "AttendanceSession",
    targetId: sessionId,
    summary: `${cls.name} (${date}): ${presentCount} Present, ${lateCount} Late, ${absentCount} Absent`
  });
  try {
    for (const rec of newRecords) {
      if (rec.status === "Absent") {
        await enqueueAttendanceNotification({
          tenantId: user.tenantId,
          studentId: rec.studentId,
          classId: cls.id,
          date,
          status: rec.status,
          isCorrection: false
        });
      }
    }
    await processPendingOutboxEvents();
  } catch {
  }
  return { session, savedCount: activeStudents.length, idempotent: false };
}
async function getTeacherHistory(user, query) {
  const repo = getRepository();
  const assignments = await getPermittedAssignments(user);
  const assignedClassIds = new Set(assignments.map((a) => a.classId));
  const classFilter = query.classId || "All";
  const dateFilter = query.date || "";
  if (classFilter !== "All" && !assignedClassIds.has(classFilter)) {
    throw new AppError(
      403,
      "You are not authorized to view history for this class.",
      ERROR_CODES.FORBIDDEN
    );
  }
  const classIdList = Array.from(assignedClassIds);
  const [rawRecords, allClasses] = await Promise.all([
    classIdList.length > 0 ? repo.listRecords(user.tenantId, {
      classIds: classFilter !== "All" ? [classFilter] : classIdList,
      date: dateFilter || void 0
    }) : Promise.resolve([]),
    repo.listClasses(user.tenantId, false)
  ]);
  const records = rawRecords.sort(
    (a, b) => a.date === b.date ? a.studentName.localeCompare(b.studentName) : b.date.localeCompare(a.date)
  );
  const classes = allClasses.filter((c) => assignedClassIds.has(c.id));
  return { records, classes };
}
async function correctTeacherAttendance(user, recordId, input) {
  const repo = getRepository();
  const record = await repo.findRecordById(user.tenantId, recordId);
  if (!record) {
    throw new AppError(404, "Attendance record not found.", ERROR_CODES.NOT_FOUND);
  }
  if (user.role === "teacher") {
    const isAssigned = await repo.isTeacherAssignedToClass(
      user.tenantId,
      user.id,
      record.classId
    );
    if (!isAssigned) {
      throw new AppError(
        403,
        "You are not authorized to correct records for this class.",
        ERROR_CODES.FORBIDDEN
      );
    }
  }
  const prevStatus = record.status;
  const { record: updated, conflict } = await repo.updateRecordWithVersion(
    user.tenantId,
    recordId,
    input.expectedUpdatedAt,
    {
      status: input.status,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      correctionCount: record.correctionCount + 1
    }
  );
  if (conflict) {
    throw new AppError(
      409,
      "This attendance record was modified by another user. Reload and review before retrying.",
      ERROR_CODES.CONFLICT
    );
  }
  if (!updated) {
    throw new AppError(404, "Attendance record not found.", ERROR_CODES.NOT_FOUND);
  }
  const shortClass = formatShortClass(record.className);
  await recordAudit({
    tenantId: user.tenantId,
    action: "ATTENDANCE_CORRECTED",
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role === "admin" ? "Admin" : "Teacher",
    targetType: "AttendanceRecord",
    targetId: record.studentCode,
    summary: `${record.studentName} (${shortClass}): ${prevStatus} \u2192 ${input.status}`,
    reason: input.reason.trim(),
    before: prevStatus,
    after: input.status
  });
  if (prevStatus !== input.status) {
    try {
      await enqueueAttendanceNotification({
        tenantId: user.tenantId,
        studentId: record.studentId,
        classId: record.classId,
        date: record.date,
        status: input.status,
        isCorrection: true
      });
      await processPendingOutboxEvents();
    } catch {
    }
  }
  return { record: updated };
}
async function getTeacherReports(user, requestedClassId) {
  const repo = getRepository();
  const [tenant, assignments, allClasses] = await Promise.all([
    repo.getTenant(user.tenantId),
    getPermittedAssignments(user),
    repo.listClasses(user.tenantId, true)
  ]);
  const assignedClassIds = new Set(assignments.map((a) => a.classId));
  const classes = allClasses.filter((c) => assignedClassIds.has(c.id));
  const selectedClassId = requestedClassId || classes[0]?.id || "";
  if (selectedClassId && !assignedClassIds.has(selectedClassId)) {
    throw new AppError(
      403,
      "Access denied to unassigned class report.",
      ERROR_CODES.FORBIDDEN
    );
  }
  const [classStudents, classRecords] = selectedClassId ? await Promise.all([
    repo.listStudents(user.tenantId, { classId: selectedClassId, status: "Active" }),
    repo.listRecords(user.tenantId, { classId: selectedClassId })
  ]) : [[], []];
  const rows = classStudents.map((stu) => {
    const recs = classRecords.filter((r) => r.studentId === stu.id);
    const present = recs.filter((r) => r.status === "Present").length;
    const late = recs.filter((r) => r.status === "Late").length;
    const absent = recs.filter((r) => r.status === "Absent").length;
    const total = recs.length;
    const termRate = calculateAttendanceRate(present + late, total);
    return {
      studentId: stu.id,
      studentCode: stu.studentCode,
      studentName: stu.name,
      present,
      late,
      absent,
      total,
      termRate
    };
  });
  return {
    classes,
    selectedClassId,
    rows,
    threshold: tenant.lowAttendanceThreshold
  };
}

// backend/src/controllers/teacherController.ts
async function listClasses2(req, res, next) {
  try {
    res.json(await listTeacherClasses(req.authUser));
  } catch (err) {
    next(err);
  }
}
async function getRoster(req, res, next) {
  try {
    const classId = typeof req.query.classId === "string" ? req.query.classId : "";
    const date = typeof req.query.date === "string" ? req.query.date : void 0;
    res.json(await getTeacherRoster(req.authUser, classId, date));
  } catch (err) {
    next(err);
  }
}
async function submitAttendance(req, res, next) {
  try {
    const result = await submitTeacherAttendance(req.authUser, {
      classId: String(req.body.classId),
      date: String(req.body.date),
      idempotencyKey: req.body?.idempotencyKey ? String(req.body.idempotencyKey) : void 0,
      entries: req.body.entries
    });
    if (result.idempotent) {
      res.json({
        session: result.session,
        savedCount: result.savedCount,
        idempotent: true
      });
      return;
    }
    res.status(201).json({
      session: result.session,
      savedCount: result.savedCount
    });
  } catch (err) {
    next(err);
  }
}
async function history(req, res, next) {
  try {
    res.json(
      await getTeacherHistory(req.authUser, {
        classId: typeof req.query.classId === "string" ? req.query.classId : void 0,
        date: typeof req.query.date === "string" ? req.query.date : void 0
      })
    );
  } catch (err) {
    next(err);
  }
}
async function correctAttendance(req, res, next) {
  try {
    res.json(
      await correctTeacherAttendance(
        req.authUser,
        String(req.params.recordId),
        {
          status: req.body.status,
          reason: String(req.body.reason),
          expectedUpdatedAt: req.body?.expectedUpdatedAt ? String(req.body.expectedUpdatedAt) : void 0
        }
      )
    );
  } catch (err) {
    next(err);
  }
}
async function reports2(req, res, next) {
  try {
    const classId = typeof req.query.classId === "string" ? req.query.classId : void 0;
    res.json(await getTeacherReports(req.authUser, classId));
  } catch (err) {
    next(err);
  }
}

// backend/src/routes/teacherRoutes.ts
var router4 = Router4();
router4.use(requireAuth, requireRole("teacher", "admin"));
router4.get("/classes", listClasses2);
router4.get("/roster", getRoster);
router4.post(
  "/attendance",
  validateRequest(validateSubmitAttendance),
  submitAttendance
);
router4.get("/history", history);
router4.patch(
  "/attendance/:recordId",
  validateRequest(validateCorrectAttendance),
  correctAttendance
);
router4.get("/reports", reports2);
var teacherRoutes_default = router4;

// backend/src/routes/index.ts
var apiRouter = Router5();
apiRouter.get("/health", health);
apiRouter.use("/auth", authRoutes_default);
apiRouter.use("/admin", adminRoutes_default);
apiRouter.use("/teacher", teacherRoutes_default);
apiRouter.use("/parent", parentRoutes_default);
apiRouter.use((_req, _res, next) => {
  next(new AppError(404, "API endpoint not found.", ERROR_CODES.NOT_FOUND));
});
var routes_default = apiRouter;

// backend/src/app.ts
function createApp() {
  const app2 = express();
  app2.set("trust proxy", 1);
  app2.disable("x-powered-by");
  app2.use(requestIdMiddleware);
  app2.use(securityHeadersMiddleware);
  app2.use(express.json({ limit: "1mb" }));
  app2.use(requestLoggerMiddleware);
  app2.use("/api/v1", routes_default);
  app2.use("/api", routes_default);
  app2.use("/api", errorHandler);
  app2.use("/api/v1", errorHandler);
  return app2;
}

// scripts/vercel-server.ts
if (!process.env.SCHOOL_SYNC_DATA_FILE) {
  process.env.SCHOOL_SYNC_DATA_FILE = "/tmp/school-sync-db.json";
}
var app = express2();
var initPromise = null;
function ensureDatabase() {
  if (!initPromise) {
    initPromise = connectDatabase().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}
app.use((req, res, next) => {
  ensureDatabase().then(() => next(), (err) => next(err));
});
app.use(createApp());
app.use((req, res) => {
  if (req.method === "GET" && !req.path.startsWith("/api")) {
    res.redirect("/");
    return;
  }
  res.status(404).json({ error: "Not found." });
});
app.use((err, _req, res, _next) => {
  console.error("Unhandled server error:", err);
  if (!res.headersSent) {
    res.status(500).json({ error: "An unexpected server error occurred." });
  }
});
var vercel_server_default = app;
export {
  vercel_server_default as default
};
