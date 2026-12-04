import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createApp } from './app.ts';
import { connectDatabase } from './config/database.ts';
import { env } from './config/env.ts';
import { logger } from './config/logger.ts';
import { startOutboxWorker, stopOutboxWorker } from './jobs/outboxWorker.ts';

const FRONTEND_DIR = path.resolve(import.meta.dirname, '..', '..', 'frontend');

function listenWithFallback(
  server: http.Server,
  initialPort: number,
  allowFallback: boolean,
  maxAttempts = 20,
): Promise<number> {
  return new Promise((resolve, reject) => {
    let attempt = 0;

    const tryListen = (port: number) => {
      const onError = (err: NodeJS.ErrnoException) => {
        server.off('listening', onListening);
        if (err.code === 'EADDRINUSE' && allowFallback && attempt < maxAttempts) {
          attempt += 1;
          const nextPort = port + 1;
          logger.warn(`Port ${port} is already in use, trying ${nextPort}...`);
          tryListen(nextPort);
          return;
        }
        reject(err);
      };

      const onListening = () => {
        server.off('error', onError);
        resolve(port);
      };

      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '0.0.0.0');
    };

    tryListen(initialPort);
  });
}

async function startServer() {
  const repo = await connectDatabase();
  const app = createApp();
  const httpServer = http.createServer(app);
  const isProd = env.nodeEnv === 'production';
  const serveFrontend = process.env.SERVE_FRONTEND !== 'false';

  if (serveFrontend) {
    if (!isProd) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        configFile: path.join(FRONTEND_DIR, 'vite.config.ts'),
        root: FRONTEND_DIR,
        server: {
          middlewareMode: true,
          ws: env.disableHmr ? false : { server: httpServer },
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.join(FRONTEND_DIR, '..', 'public');
      const indexHtmlPath = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtmlPath)) {
        app.use(express.static(distPath));
        app.get('*', (req, res, next) => {
          if (req.path.startsWith('/api')) {
            next();
            return;
          }
          res.sendFile(indexHtmlPath);
        });
      } else {
        app.get('/', (_req, res) => {
          res.json({ ok: true, service: 'school-sync-api', health: '/api/health' });
        });
      }
    }
  }

  startOutboxWorker();

  const boundPort = await listenWithFallback(httpServer, env.port, !env.hasExplicitPort);
  logger.info(`School Sync server running at http://localhost:${boundPort}`, {
    port: boundPort,
    dbMode: repo.mode,
    nodeEnv: env.nodeEnv,
  });

  const shutdown = () => {
    stopOutboxWorker();
    httpServer.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  logger.error('Failed to start server', {
    error: err instanceof Error ? err.message : 'Unknown startup error',
  });
  process.exit(1);
});
