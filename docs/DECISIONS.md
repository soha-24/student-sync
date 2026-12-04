# DECISIONS LOG

## DEC-001
- **Decision**: Implement a Repository Pattern with Mongoose ODM (MongoDB) as primary persistence and a local JSON file (`data/school-sync-db.json`) fallback when `MONGODB_URI` is unset.
- **Why**: PRD v1.0 and the Architecture Diagram require MongoDB + Mongoose ODM, while the local development machine does not have `mongod` installed and the existing AI Studio prototype stores state in `data/school-sync-db.json`.
- **Alternatives considered**: (1) Strict MongoDB only (breaks `npm run dev` locally without external MongoDB); (2) JSON file only (fails PRD/Architecture MERN requirement).
- **Impact**: All domain services depend only on repository interfaces; switching between JSON dev mode and production MongoDB requires only setting `MONGODB_URI`.
- **Date**: 2026-12-04

## DEC-002
- **Decision**: Preserve `/api/*` endpoint paths and include `{ error, success: false, code, message, errors }` in error JSON responses (and mount `/api/v1/*` alias pointing to the same routers).
- **Why**: The existing React frontend (`src/lib/api.ts` and `src/pages/**`) calls `/api/*` and reads `data.error`. Preserving `/api/*` and `error` guarantees 100% frontend compatibility with zero frontend breakage, while `/api/v1/*` and structured error fields satisfy the backend API standard.
- **Alternatives considered**: Breaking change to `/api/v1/*` only (would break all frontend API calls or require rewriting frontend files).
- **Impact**: Zero changes required to existing frontend; consistent error shape across all routes.
- **Date**: 2026-12-04

## DEC-003
- **Decision**: Scope deployment to single-school default tenant (`schoolsync`) while enforcing `tenantId` across all models, session claims, services, and repositories.
- **Why**: PRD v1.0 assumes a single-school MVP and defers multi-school tenant provisioning/billing, while the Architecture Diagram mandates `tenantId`-scoped isolation.
- **Alternatives considered**: Implementing unrequested SaaS tenant-provisioning and billing endpoints.
- **Impact**: Production-safe tenant boundaries from day one without speculative SaaS billing/onboarding bloat.
- **Date**: 2026-12-04

## DEC-004
- **Decision**: Keep stateless HMAC-SHA256 bearer/cookie session tokens with server-side `jti` revocation persistence and live DB user-active verification on every request.
- **Why**: Matches existing `src/lib/api.ts` (`Authorization: Bearer <token>` + `credentials: 'same-origin'` cookie) and ensures deactivated users or logged-out tokens are rejected immediately.
- **Alternatives considered**: Express server-side session store only (would break bearer token usage in `sessionStorage`).
- **Impact**: Stateless horizontal scaling support with immediate revocation via database `revokedTokens` check.
- **Date**: 2026-12-04

## DEC-005
- **Decision**: Implement decoupled in-app notifications using a persistent Outbox queue (`OutboxEvent`) processed asynchronously with retry and dead-letter states.
- **Why**: PRD NFR-REL-02 and Architecture Diagram Section 3D mandate that notification failures must never roll back committed attendance records.
- **Alternatives considered**: Synchronous inline notification creation only without retry/DLQ tracking.
- **Impact**: Attendance submissions commit atomically; notifications process reliably with `pending -> processed / dead_letter` observability.
- **Date**: 2026-12-04
