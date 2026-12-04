# TODO

## Phase 1 — Context & Foundation
- [x] Inspect PRD, architecture diagram, frontend, and existing backend
- [x] Create `/docs` AI Context System & `MEMORY.md`
- [x] Update `.env.example` and install `mongoose`
- [x] Implement `server/config/` (`env.ts`, `logger.ts`, `database.ts`)
- [x] Implement `server/constants/` and `server/utils/` (`AppError`, `crypto`, `dates`, `strings`)

## Phase 2 — Models & Repositories
- [x] Implement Mongoose schemas & domain interfaces (`server/models/`)
- [x] Implement repository interfaces (`server/repositories/interfaces.ts`)
- [x] Implement JSON fallback repository (`server/repositories/jsonRepository.ts`)
- [x] Implement Mongoose repository (`server/repositories/mongoRepository.ts`)

## Phase 3 — Middleware, Validators, Services, Controllers, Routes, Worker
- [x] Implement middlewares (`requestId`, `securityHeaders`, `rateLimit`, `requestLogger`, `auth`, `validate`, `errorHandler`)
- [x] Implement input validators (`server/validators/index.ts`)
- [x] Implement outbox notification worker (`server/jobs/outboxWorker.ts`)
- [x] Implement services (`auth`, `admin`, `teacher`, `parent`, `audit`)
- [x] Implement controllers & routes (`auth`, `admin`, `teacher`, `parent`, `health`)
- [x] Wire `server/app.ts` and thin `server.ts` bootstrap

## Phase 4 — Verification & Finalization
- [x] Add unit and integration tests (`tests/unit/`, `tests/integration/`)
- [x] Run `npm test`, `npm run lint`, `npm run build`
- [x] Update `README.md`, `MEMORY.md`, `TODO.md`, and `CHANGELOG.md`

## External / Deferred (PRD Phase 2/3)
- [!] Configure live `MONGODB_URI` in deployment environment — waiting for MongoDB cluster URI
- [!] External Email/SMS notification delivery adapter — waiting for provider selection and school consent
