# PROJECT CONTEXT

## Project Name
Oakridge Attendance (School Sync) — Student Attendance and Monitoring System

## Project Purpose
A role-based web application for school attendance capture and parent monitoring, giving administrators centralized student/staff/class/guardian management, teachers fast assigned-class roster submission and audited corrections, and parents real-time visibility into linked children's attendance and notifications.

## Target Users
- **Admin** (`admin`): School office administrators managing students, teachers, classes, guardian links, reports, and audit logs.
- **Teacher** (`teacher`): Classroom/subject teachers marking daily attendance for assigned classes and submitting audited corrections.
- **Parent / Guardian** (`parent`): Linked parents/guardians viewing today's status, history, monthly summaries, and absence notifications for linked children only.

## Core Modules
1. **Identity & Session Auth**: Sign-in, logout (token revocation), current-user check, password reset request/confirmation, account activation/deactivation.
2. **School Records (Admin)**: Students, classes/sections, teacher provisioning & class assignments, guardian linking/verification/revocation.
3. **Attendance Capture & Corrections (Teacher/Admin)**: Assigned-class rosters, school-calendar checks, idempotent submission, optimistic concurrency, audited corrections.
4. **Parent Visibility**: Linked-child dashboard, multi-child switching, date-wise history, monthly summary, notifications & read-state.
5. **Reporting & Exports**: Admin school-wide reports, low-attendance threshold alerts, teacher class summaries, audited CSV/PDF export metadata.
6. **Notifications & Outbox Worker**: Decoupled in-app absence/correction notifications via persistent outbox queue with retry/dead-letter handling.
7. **Audit Trail**: Append-only audit events for authentication, account/role changes, student/class/teacher updates, guardian links, attendance submissions/corrections, and exports.

## Technology Stack
- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS 4 (`src/`)
- **Backend**: Node.js, Express 4, TypeScript (`tsx` in dev), modular monolith (`server/`)
- **Database**: MongoDB with Mongoose ODM (`MONGODB_URI` configured), with automatic local JSON repository fallback (`data/school-sync-db.json`) when `MONGODB_URI` is unset
- **Testing**: Node built-in test runner (`node:test` via `tsx --test`)

## Backend Architecture
Modular monolith following `Route -> Middleware -> Controller -> Service -> Repository -> Database` inside `server/`, mounted alongside Vite/static SPA serving in `server.ts`.

## Authentication & Authorization Strategy
- Stateless HMAC-SHA256 signed bearer/cookie tokens (`jti`, `sub`, `tenantId`, `role`, `exp`) with persistent `jti` revocation on logout and live active-user/membership verification on every protected request.
- Scrypt password hashing (`salt:hash`) with `crypto.timingSafeEqual`.
- Server-side RBAC + resource/object-level authorization (teacher-class assignments, parent-activated guardian links, derived `tenantId`).

## Important Integrations
- **MongoDB**: Primary datastore via Mongoose ODM (optional local JSON fallback for zero-dependency dev).
- **Email/SMS**: Out of MVP scope; in-app notifications only via internal outbox worker (`OutboxEvent`).

## Current Implementation Status & Phase
- **Phase**: Converting existing single-file prototype (`server.ts`) into a production-ready modular backend aligned with PRD v1.0, Architecture Diagram, and existing React frontend.

## Important Constraints
- Preserve existing `/api/*` endpoints, request/response shapes, and `{ error }` JSON error field expected by `src/lib/api.ts` and `src/pages/*`.
- Never trust client-supplied `userId`, `role`, or `tenantId`; derive from authenticated session and database records.
- Single-school default tenant (`schoolsync`) for MVP while keeping all tenant-owned models and repositories `tenantId`-scoped.
- Notification failures must never roll back committed attendance records.
