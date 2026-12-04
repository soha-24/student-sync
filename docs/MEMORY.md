# PROJECT MEMORY

## Current State
- **Backend status**: Modular backend implemented, wired, and verified.
- **Current module**: All core P0/P1 modules completed.
- **Phase**: Production-ready backend complete; ready for optional external MongoDB / email/SMS integration when provisioned.

## Completed
- `server/config/`: `env.ts`, `logger.ts` (structured JSON + redaction), `database.ts` (Mongoose + JSON fallback).
- `server/models/`: `domain.ts`, `mongooseSchemas.ts` (12 Mongoose schemas with `tenantId`-leading indexes).
- `server/repositories/`: `interfaces.ts`, `seed.ts`, `jsonRepository.ts`, `mongoRepository.ts`.
- `server/middlewares/` & `server/validators/`: `requestId`, `securityHeaders`, `rateLimit`, `requestLogger`, `auth`, `validate`, `errorHandler`, and request validators.
- `server/jobs/`: `outboxWorker.ts` (decoupled notification delivery with retry & `dead_letter`).
- `server/services/`, `server/controllers/`, `server/routes/`: `auth`, `admin`, `teacher`, `parent`, `audit`, `health`.
- `server/app.ts` & `server.ts`: Modular Express app + Vite/static SPA bootstrap + port fallback.
- `tests/`: 16 unit and integration tests passing (`auth`, `RBAC`, object-level auth, attendance idempotency/concurrency, admin CRUD/filters, password reset, reports, rate limiting, outbox retry/`dead_letter`, and disk persistence).
- Verified `NODE_ENV=production node server.ts` runs natively on Node v24.18.0 without `tsx`.

## In Progress
- None.

## Important Decisions
- `DEC-001`: Mongoose/MongoDB primary + local JSON (`data/school-sync-db.json`) fallback when `MONGODB_URI` is unset.
- `DEC-002`: Preserve `/api/*` paths (with `/api/v1/*` alias) and include both `error` and `{ success: false, code, message, errors }` in error payloads.
- `DEC-003`: Single-school default tenant (`schoolsync`) with `tenantId` scoping across all repositories/models.
- `DEC-004`: HMAC-SHA256 bearer/cookie tokens with `jti` revocation and live active-user lookup.
- `DEC-005`: Decoupled outbox queue (`OutboxEvent`) + worker for in-app absence/correction notifications.

## Important Constraints
- `AUTH_SECRET` (>=32 chars) is enforced at startup when `NODE_ENV=production`.
- Preserve frontend `/api/*` contract in `src/lib/api.ts` and `src/pages/**`.

## Known Issues
- Live MongoDB Atlas/local `mongod` connection was not executed in this environment (`mongod` not installed; verified via Mongoose schema compilation and JSON repository runtime).

## Next Actions
- Configure `MONGODB_URI` and `AUTH_SECRET` in deployment `.env` when deploying against MongoDB.
- Wire external email/SMS provider adapter into `server/jobs/outboxWorker.ts` if out-of-app notifications are approved (PRD Phase 2/3).

## Important Files
- `server/app.ts` — Express API setup and centralized error handling.
- `server.ts` — Server bootstrap.
- `server/repositories/interfaces.ts` — Tenant-scoped repository contract.
- `docs/API_CONTRACT.md` — REST contract.
