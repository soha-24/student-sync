# CHANGELOG

## [2026-12-04]
### Added
- Created `/docs` AI Context System (`CONTEXT.md`, `REQUIREMENTS.md`, `ARCHITECTURE.md`, `API_CONTRACT.md`, `DATABASE.md`, `DECISIONS.md`, `BUSINESS_RULES.md`, `SECURITY.md`, `ERROR_HANDLING.md`, `VALIDATION.md`, `TESTING.md`, `DEPLOYMENT.md`, `CHANGELOG.md`, `TODO.md`, `MEMORY.md`).
- Implemented modular backend architecture under `server/` (`config/`, `constants/`, `models/`, `repositories/`, `services/`, `controllers/`, `routes/`, `middlewares/`, `validators/`, `jobs/`, `utils/`, `app.ts`).
- Added Mongoose ODM models and `MongoRepository` alongside `JsonRepository` fallback.
- Added `/api/auth/reset-confirm` single-use hashed password reset completion endpoint and `/api/v1/*` API alias.
- Added `OutboxEvent` worker with bounded retry and dead-letter handling.
- Added unit and integration test suite (`tests/unit/`, `tests/integration/`) covering 16 end-to-end, security, outbox, and persistence cases, plus `npm test` script.

### Changed
- Refactored monolithic `server.ts` into a thin bootstrap (`server.ts`) delegating to `server/app.ts`.
- Standardized API error envelope (`{ success, message, error, code, requestId, errors }`) via centralized `errorHandler`.
- Updated `.env.example` and `README.md`.

### Removed
- Removed superseded prototype files `server/auth.ts` and `server/store.ts`.
