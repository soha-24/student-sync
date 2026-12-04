# DEPLOYMENT

## Environment Variables
See `.env.example`:
- `PORT`: HTTP server port (default `3000`, auto-fallback in dev when unset).
- `NODE_ENV`: `development` | `production` | `test`.
- `AUTH_SECRET`: Strong random secret (>=32 chars) for signing session tokens (required in production).
- `MONGODB_URI`: MongoDB connection string (when omitted in dev/test, falls back to `data/school-sync-db.json`).
- `CORS_ORIGIN`: Allowed origin(s) for CORS (optional; same-origin by default).
- `SCHOOL_DATE_MAX`: Optional max allowed attendance date override (defaults to tenant `schoolDate + 1 day` policy).
- `LOG_LEVEL`: `info` | `warn` | `error` | `debug`.

## Commands
- Install: `npm install`
- Development (Express API + Vite HMR): `npm run dev`
- Typecheck: `npm run lint`
- Build client: `npm run build`
- Production start: `NODE_ENV=production node server.ts` (or `npm start`)
- Tests: `npm test`

## Health & Monitoring
- `GET /api/health` returns `{ ok: true, dbMode, timestamp }` for load balancer health checks.
- Structured JSON logs include `requestId`, `method`, `path`, `status`, `durationMs`, and `tenantId`, with sensitive fields redacted.
