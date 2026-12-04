# Oakridge Attendance (School Sync)

Role-based Student Attendance and Monitoring System for school administrators, teachers, and parents.

## Tech Stack
- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS 4 (`src/`)
- **Backend**: Node.js, Express 4, TypeScript (`server/`), Mongoose ODM (`mongodb` primary + local JSON fallback)
- **Testing**: Node `node:test` via `tsx --test` (`tests/`)

## Requirements
- Node.js 22+
- Optional: MongoDB instance (`MONGODB_URI`); when omitted locally, the server persists to `data/school-sync-db.json`.

## Setup & Running Locally
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` (optional for local dev; required for production `AUTH_SECRET` and `MONGODB_URI`):
   ```bash
   cp .env.example .env
   ```
3. Start development server (Express API + Vite HMR):
   ```bash
   npm run dev
   ```
4. Typecheck, build, and run tests:
   ```bash
   npm run lint
   npm run build
   npm test
   ```

## Project Structure
- `server/` — Modular monolith (`config/`, `constants/`, `models/`, `repositories/`, `services/`, `controllers/`, `routes/`, `middlewares/`, `validators/`, `jobs/`, `utils/`, `app.ts`)
- `server.ts` — Application bootstrap (DB connection, Express + Vite/static SPA, outbox worker, HTTP listener)
- `src/` — React frontend
- `docs/` — Architecture, API contract, database schema, business rules, security, testing, and memory context
- `tests/` — Unit and integration test suites

## API Documentation & Deployment
- API contract: [docs/API_CONTRACT.md](docs/API_CONTRACT.md)
- Deployment & env guide: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- Production start: `NODE_ENV=production npm start` (after `npm run build`)
