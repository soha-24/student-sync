# DATABASE DESIGN

Primary: **MongoDB + Mongoose ODM** (`MONGODB_URI`). Fallback: **JSON store** (`data/school-sync-db.json`) when `MONGODB_URI` is unset.

## Collections & Entities

### 1. `tenants` (`Tenant`)
- Fields: `id` (string, unique), `name`, `academicYear`, `timezone`, `cutoffTime`, `schoolDate`, `lowAttendanceThreshold` (number, default 85).

### 2. `users` (`User`)
- Fields: `id`, `tenantId`, `email`, `name`, `initials`, `role` (`admin|teacher|parent`), `subtitle`, `active` (boolean), `passwordHash`, `createdAt`.
- Indexes: `{ tenantId: 1, email: 1 }` (unique), `{ tenantId: 1, role: 1, active: 1 }`, `{ id: 1 }` (unique).
- Soft deactivation: `active: false` preserves historical references while blocking auth.

### 3. `classes` (`ClassSection`)
- Fields: `id`, `tenantId`, `name`, `sessionType`, `cutoffTime`, `academicYear`, `active`, `homeroomTeacherId`, `homeroomTeacherName`.
- Indexes: `{ tenantId: 1, academicYear: 1, name: 1 }` (unique), `{ tenantId: 1, active: 1 }`.

### 4. `teacher_assignments` (`TeacherAssignment`)
- Fields: `id`, `tenantId`, `teacherId`, `classId`, `subject`, `isHomeroom`, `scheduleTime`, `active`.
- Indexes: `{ tenantId: 1, teacherId: 1, active: 1 }`, `{ tenantId: 1, teacherId: 1, classId: 1 }`.

### 5. `students` (`Student`)
- Fields: `id`, `tenantId`, `studentCode`, `name`, `classId`, `className`, `status` (`Active|Inactive`), `createdAt`.
- Indexes: `{ tenantId: 1, studentCode: 1 }` (unique), `{ tenantId: 1, classId: 1, status: 1 }`.

### 6. `guardian_links` (`GuardianLink`)
- Fields: `id`, `tenantId`, `guardianId`, `guardianName`, `guardianEmail`, `studentId`, `studentCode`, `studentName`, `className`, `relationship`, `status` (`Activated|Invited|Revoked`), `verifiedAt`.
- Indexes: `{ tenantId: 1, guardianId: 1, status: 1 }`, `{ tenantId: 1, studentId: 1, status: 1 }`.

### 7. `attendance_sessions` (`AttendanceSession`)
- Fields: `id`, `tenantId`, `classId`, `className`, `date`, `sessionName`, `teacherId`, `teacherName`, `status` (`Submitted|Pending`), `submittedAt`, `version`, `idempotencyKey`.
- Indexes: `{ tenantId: 1, classId: 1, date: 1 }` (unique), `{ tenantId: 1, idempotencyKey: 1 }` (unique sparse).

### 8. `attendance_records` (`AttendanceRecord`)
- Fields: `id`, `tenantId`, `sessionId`, `classId`, `className`, `date`, `sessionName`, `studentId`, `studentCode`, `studentName`, `status` (`Present|Late|Absent`), `recordedById`, `recordedByName`, `updatedAt`, `correctionCount`.
- Indexes: `{ tenantId: 1, sessionId: 1, studentId: 1 }` (unique), `{ tenantId: 1, studentId: 1, date: -1 }`, `{ tenantId: 1, classId: 1, date: -1 }`.

### 9. `notifications` (`Notification`)
- Fields: `id`, `tenantId`, `recipientUserId`, `studentId`, `studentName`, `className`, `date`, `title`, `message`, `guidance`, `type` (`ABSENCE_ALERT|LATE_ALERT|CORRECTION_UPDATE`), `read`, `deliveryStatus` (`Delivered|Queued|Failed`), `createdAt`.
- Indexes: `{ tenantId: 1, recipientUserId: 1, createdAt: -1 }`, `{ tenantId: 1, recipientUserId: 1, studentId: 1, date: 1, type: 1 }`.

### 10. `outbox_events` (`OutboxEvent`)
- Fields: `id`, `tenantId`, `eventType`, `payload`, `status` (`pending|processed|failed|dead_letter`), `attempts`, `nextAttemptAt`, `lastError`, `createdAt`, `processedAt`.
- Indexes: `{ status: 1, nextAttemptAt: 1 }`, `{ tenantId: 1, createdAt: -1 }`.

### 11. `audit_events` (`AuditEvent`)
- Fields: `id`, `tenantId`, `timestamp`, `action`, `actorId`, `actorName`, `actorRole`, `targetType`, `targetId`, `summary`, `reason`, `before`, `after`, `requestId`.
- Append-only; never updated or deleted by user actions.
- Indexes: `{ tenantId: 1, timestamp: -1 }`.

### 12. `revoked_tokens` (`RevokedToken`) & `password_reset_tokens` (`PasswordResetToken`)
- `revoked_tokens`: `jti` (unique), `tenantId`, `expiresAt` (TTL index).
- `password_reset_tokens`: `id`, `tenantId`, `userId`, `tokenHash` (unique), `expiresAt` (TTL index), `usedAt`.
