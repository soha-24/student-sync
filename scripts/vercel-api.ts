import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';
import { createApp } from '../backend/src/app.ts';
import { connectDatabase } from '../backend/src/config/database.ts';

let app: Express | null = null;
let initPromise: Promise<void> | null = null;

async function initialize(): Promise<void> {
  // On serverless platforms the filesystem is read-only except /tmp, so the
  // JSON fallback database (when MONGODB_URI is unset) must live there.
  if (!process.env.SCHOOL_SYNC_DATA_FILE) {
    process.env.SCHOOL_SYNC_DATA_FILE = '/tmp/school-sync-db.json';
  }
  await connectDatabase();
  app = createApp();
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (!initPromise) {
    initPromise = initialize().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;

  if (!app) {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: 'API failed to initialize.' }));
    return;
  }

  // Dispatch the request through the full Express application and wait until
  // the response is closed so the serverless invocation stays alive.
  await new Promise<void>((resolve) => {
    res.on('close', () => resolve());
    // @ts-expect-error Express app is callable as a Node request handler.
    app(req, res);
  });
}
