# BUSINESS RULES

All rules below are enforced server-side in Services/Middleware regardless of frontend checks.

- **BR-001 (Authentication & Active Status)**: Only active, admin-provisioned users may hold a session. Deactivating an account immediately blocks new logins and invalidates subsequent protected API calls.
- **BR-002 (Derived Tenant Context)**: `tenantId` is always derived from the authenticated user record; client-supplied `tenantId` values are ignored.
- **BR-003 (Role Isolation)**:
  - `admin` accesses `/api/admin/*` and may also inspect `/api/teacher/*` rosters/reports for oversight.
  - `teacher` accesses `/api/teacher/*` only for classes where they have an active `TeacherAssignment`.
  - `parent` accesses `/api/parent/*` only for students linked via an `Activated` `GuardianLink`.
- **BR-004 (Unique Identifiers)**:
  - User `email` is unique (case-insensitive) within the tenant.
  - `studentCode` is unique (case-insensitive) within the tenant.
  - Class `name` + `academicYear` is unique (case-insensitive) within the tenant.
- **BR-005 (Historical Attribution)**: Updating a student's class or deactivating a student preserves past `AttendanceRecord` `classId`/`className` attribution. Inactive students are excluded from new class rosters.
- **BR-006 (Guardian Linking)**:
  - Staff/admin emails cannot be linked as parent accounts (`409 Conflict`).
  - Linking an already-activated parent+student pair is idempotent (`200 OK` returning existing link).
  - Revoking a guardian link immediately denies parent access to that student on the next API request (`403 Forbidden`).
- **BR-007 (Attendance Calendar Policy)**: Attendance cannot be submitted for weekends (Sat/Sun) or future dates beyond the configured school calendar boundary (`schoolDate` / allowed window).
- **BR-008 (Complete Roster & Duplicate Prevention)**:
  - Every `Active` student in the class roster must receive `Present`, `Late`, or `Absent` at submission; incomplete submissions are rejected (`400`).
  - Repeated requests with the same `idempotencyKey` return the already committed session (`200 OK`, `idempotent: true`).
  - Duplicate submissions for the same `(tenantId, classId, date)` without matching idempotency key are rejected (`409 Conflict`).
- **BR-009 (Audited Attendance Corrections)**:
  - Post-submission edits must use the correction endpoint (`PATCH /api/teacher/attendance/:recordId`) with a mandatory `reason` (min 3 chars).
  - Corrections increment `correctionCount`, support optional optimistic concurrency version check (`expectedUpdatedAt` / `version`), and always append an `ATTENDANCE_CORRECTED` audit event with `before` and `after` status.
- **BR-010 (Decoupled Notifications)**: Saving `Absent` or correcting an attendance status enqueues an outbox notification event for `Activated` guardians. Notification failures never roll back saved attendance. Duplicate absence alerts for the same `(tenantId, recipientUserId, studentId, date, ABSENCE_ALERT)` are prevented.
- **BR-011 (Parent Visibility & Summary)**:
  - If today's session is not yet submitted for a child's class, parent overview shows `'Not yet submitted'` rather than `'Absent'`.
  - Attendance rate = `Math.round(((present + late) / eligible) * 1000) / 10`, defaulting to `100` when `eligible === 0`.
- **BR-012 (Password Reset)**: Reset requests return a generic success message regardless of whether the email exists. Reset tokens are single-use, hashed at rest, and expire after 15 minutes.
