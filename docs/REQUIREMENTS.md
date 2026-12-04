# BACKEND REQUIREMENTS

Derived from `public/assets/aistudio/student_attendance_monitoring_system_prd_c9afc9ae.pdf` (PRD v1.0) and existing frontend expectations.

## Authentication & Account Management
- **REQ-001** (FR-AUTH-01, P0): Authenticate users with admin-provisioned email/password credentials; reject invalid credentials with generic error; enforce active account check. *Impact*: Auth routes, session token service, scrypt verification. *Status*: Implemented (refactoring to modular layers).
- **REQ-002** (FR-AUTH-02, P0): Enforce server-side RBAC on all protected endpoints. *Impact*: `requireAuth`, `requireRole` middleware + audit denial logging. *Status*: Implemented.
- **REQ-003** (FR-AUTH-03, P0): Support logout and server-side token invalidation (`jti` revocation). *Impact*: Logout endpoint + revoked token persistence. *Status*: Implemented.
- **REQ-004** (FR-AUTH-04, P1): Provide secure password reset flow with single-use, time-limited reset tokens. *Impact*: `PasswordResetToken` model/store + `/api/auth/reset-request` + `/api/auth/reset-confirm`. *Status*: Partial (confirm endpoint pending).
- **REQ-005** (FR-AUTH-05, P0): Allow admin to activate/deactivate accounts and revoke/reject sessions of deactivated users immediately. *Impact*: Admin teacher/user status update + active check in `requireAuth`. *Status*: Implemented.

## Admin & School Record Management
- **REQ-006** (FR-ADM-01, P0): Admin CRUD and deactivation for student records; reject duplicate `studentCode` within tenant; preserve historical attendance on deactivation. *Impact*: Student model/repo/service/routes. *Status*: Implemented.
- **REQ-007** (FR-ADM-02, P0): Admin CRUD and activation status for class/section records; enforce unique class name per academic year and tenant. *Impact*: ClassSection model/repo/service/routes. *Status*: Implemented.
- **REQ-008** (FR-ADM-03, P0): Admin teacher creation, status toggling, and class/subject assignments. *Impact*: User + TeacherAssignment models/repos/services/routes. *Status*: Implemented.
- **REQ-009** (FR-ADM-04, P0): Admin guardian account provisioning and linking/verification/revocation to one or more students; idempotent duplicate active link handling. *Impact*: GuardianLink model/repo/service/routes. *Status*: Implemented.
- **REQ-010** (FR-ADM-05, P1): Search/filtering of student records (supported via student list & query filters). *Impact*: Student query endpoint. *Status*: Implemented.
- **REQ-011** (FR-ADM-06, P1): Preserve historical attendance class attribution when a student transfers to a new class. *Impact*: AttendanceRecord stores snapshot `classId`/`className`. *Status*: Implemented.

## Teacher Attendance Management
- **REQ-012** (FR-ATT-01, P0): Scope teacher classes and rosters strictly to active assignments; deny unassigned class access server-side. *Impact*: Teacher service assignment checks. *Status*: Implemented.
- **REQ-013** (FR-ATT-02, P0): Validate selected class and date against school calendar rules (no future dates beyond configured school policy, no weekends/holidays). *Impact*: Calendar validation utility + roster/submit endpoints. *Status*: Implemented.
- **REQ-014** (FR-ATT-03, FR-ATT-04, P0): Require valid status (`Present`, `Late`, `Absent`) for every active roster student; reject partial/incomplete submissions. *Impact*: Attendance validator & service. *Status*: Implemented.
- **REQ-015** (FR-ATT-05, NFR-REL-01, P0): Prevent duplicate attendance records per student/class/date using unique constraints and `idempotencyKey`. *Impact*: AttendanceSession unique index + idempotency lookup. *Status*: Implemented.
- **REQ-016** (FR-ATT-06, P0): Return saved session metadata and record count on submission. *Impact*: Submit response contract. *Status*: Implemented.
- **REQ-017** (FR-ATT-07, P0): Allow authorized post-submission correction with mandatory reason (>=3 chars), optimistic concurrency check where provided, and full before/after audit event. *Impact*: PATCH attendance record + audit trail. *Status*: Implemented (enhancing version check).
- **REQ-018** (FR-ATT-08, FR-ATT-09, P1/P0): Teacher attendance history filtered by assigned class/date and reconciled class totals/percentages. *Impact*: Teacher history & reports endpoints. *Status*: Implemented.

## Parent Panel & Notifications
- **REQ-019** (FR-PAR-01, NFR-PRIV-01, P0): Strictly scope parent APIs to `Activated` guardian links; return `403` on unlinked student requests without leaking data. *Impact*: Parent service authorization check. *Status*: Implemented.
- **REQ-020** (FR-PAR-02, FR-PAR-03, FR-PAR-04, P0): Provide latest attendance status (`Not yet submitted` if absent session), date-wise history, and monthly summary/percentage. *Impact*: Parent overview service. *Status*: Implemented.
- **REQ-021** (FR-PAR-05, P1): Support switching between multiple linked children cleanly. *Impact*: `studentId` query param + `linkedStudents` list. *Status*: Implemented.
- **REQ-022** (FR-PAR-06, FR-NOT-01, P1): Create deduplicated in-app absence/correction notifications for linked active parents via decoupled outbox worker; allow listing and marking read/read-all. *Impact*: Outbox worker + Notification repo/service/routes. *Status*: Implemented (upgrading to async outbox worker with retry/DLQ).

## Reporting, Audit & Platform
- **REQ-023** (FR-REP-01..04, P0/P1): Admin attendance reports by class and date range, low-attendance threshold flagging (`< 85%`), teacher summaries, and audited CSV/PDF export logging. *Impact*: Report service + audit logging. *Status*: Implemented.
- **REQ-024** (Section 18, NFR-OBS-01, NFR-SEC-04, P0): Centralized error handling, request ID correlation, login rate limiting, security headers, redacted structured logging, and append-only audit logs. *Impact*: Middlewares + logger + audit service. *Status*: Pending hardening.
- **REQ-025** (ASSUMPTION, P0): Support both MongoDB/Mongoose primary persistence and local JSON fallback when `MONGODB_URI` is unset so local dev/tests run without a local `mongod` daemon. *Impact*: Repository interface + Mongoose & JSON adapters. *Status*: Pending.
