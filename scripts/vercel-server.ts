import express, { type Request, type Response, type NextFunction } from 'express';
import { createApp } from '../backend/src/app.ts';
import { connectDatabase } from '../backend/src/config/database.ts';

// On serverless the filesystem is read-only except /tmp, so the JSON
// fallback database (when MONGODB_URI is unset) must live there.
if (!process.env.SCHOOL_SYNC_DATA_FILE) {
  process.env.SCHOOL_SYNC_DATA_FILE = '/tmp/school-sync-db.json';
}

const app = express();

let initPromise: Promise<void> | null = null;

function ensureDatabase(): Promise<void> {
  if (!initPromise) {
    initPromise = connectDatabase().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

// Initialize the repository before any route runs (connects MongoDB when
// MONGODB_URI is set; otherwise the JSON fallback is seeded lazily).
app.use((req: Request, res: Response, next: NextFunction) => {
  ensureDatabase().then(() => next(), (err) => next(err));
});

// Full School Sync API (mounts /api and /api/v1 routers).
app.use(createApp());

// Non-API GET requests fall through here; static assets are served from
// public/ by the Vercel CDN, so anything left is a client route -> home.
app.use((req: Request, res: Response) => {
  if (req.method === 'GET' && !req.path.startsWith('/api')) {
    res.redirect('/');
    return;
  }
  res.status(404).json({ error: 'Not found.' });
});

// Error handler so a thrown error can't leave the function in a bad state.
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled server error:', err);
  if (!res.headersSent) {
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  }
});

export default app;
