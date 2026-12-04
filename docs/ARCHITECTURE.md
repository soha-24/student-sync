# ARCHITECTURE

Derived from `public/assets/aistudio/student_attendance_production_saas_architecture__1__44da3c8b.pdf`.

## System Shape
**Modular Monolith** (Node.js + Express + TypeScript + Mongoose ODM), serving the React/Vite SPA and REST API from a single deployable backend.

## Request & Data Flow
```text
React Web App (src/)
   ↓ HTTPS / HTTP (/api/*)
Express Edge Middleware (Request ID -> Security Headers -> CORS -> Rate Limit -> JSON Body Parser)
   ↓
Route Layer (server/routes/*) — HTTP method, path, middleware binding only
   ↓
Auth & Context Middleware (requireAuth -> active user/tenant resolution -> requireRole)
   ↓
Validation Middleware (server/validators/*)
   ↓
Controller Layer (server/controllers/*) — HTTP request parsing, service call, status code & response
   ↓
Service Layer (server/services/*) — Business rules, idempotency, concurrency, audit & outbox emission
   ↓
Repository Layer (server/repositories/*) — Tenant-scoped data access (Mongoose ODM or JSON fallback)
   ↓
Database (MongoDB / data/school-sync-db.json)
```

## Async Notification Outbox Flow
```text
AttendanceService commits Session + Records + OutboxEvent (status: 'pending')
   ↓ (decoupled; notification error never rolls back attendance)
OutboxWorker (server/jobs/outboxWorker.ts)
   ↓ claims pending events -> deduplicates -> creates Notification -> marks 'processed'
   ↓ on error: increments attempts, schedules bounded backoff retry -> 'dead_letter' after max attempts
```

## Backend Directory Structure
```text
server/
├── config/          # env.ts, database.ts, logger.ts
├── constants/       # roles, statuses, errorCodes
├── models/          # Mongoose schemas & TypeScript domain interfaces
├── repositories/    # Repository interfaces + Mongoose & JSON implementations
├── services/        # Auth, Admin, Teacher, Parent, Report, Audit, Notification services
├── controllers/     # Thin HTTP controllers per domain
├── routes/          # Express routers (/api/auth, /api/admin, /api/teacher, /api/parent, /api/health)
├── middlewares/     # requestId, securityHeaders, rateLimit, auth, validate, errorHandler
├── validators/      # Request payload & param validation functions
├── jobs/            # Outbox notification worker
├── utils/           # crypto/tokens, dates, initials, AppError
└── app.ts           # Express app factory (API + error middleware; Vite/static mounted in server.ts)
```

## Multi-Tenancy Isolation Model
- Shared database / shared collections with mandatory `tenantId` on all tenant-owned entities.
- `tenantId` is always derived from `req.authUser.tenantId` (set by `requireAuth`), never trusted from request body/query/headers.
- Every repository read and write method accepts `tenantId` as an explicit parameter.
