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

## Deploying to Vercel (frontend + API together)

The Express API is bundled into a single Vercel serverless function (`api/[...path].js`) by `npm run build:api` (esbuild). Requests to `/api/*` are served by it; everything else is the static SPA from `frontend/dist`.

1. Push to GitHub; the Vercel project deploys on push.
2. In the Vercel project settings, set these Environment Variables:
   - `AUTH_SECRET` (required, 32+ random characters) — signs session tokens.
   - `MONGODB_URI` (recommended) — on serverless the JSON fallback database lives in `/tmp` and resets on cold starts, so use a hosted MongoDB (free Atlas tier works) for durable data.
3. Redeploy. Verify with `https://<your-app>.vercel.app/api/health`.

Demo credentials after deploy: admin `p.kapoor@schoolsync.edu`, teacher `m.vance@schoolsync.edu`, parent `j.lin@schoolsync-family.org` — password `schoolsync2026` (when using the seeded JSON fallback; with MongoDB the seed runs on first connect).

Note: `data/` is gitignored, so the serverless JSON fallback always reseeds from code on cold start.
