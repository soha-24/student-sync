import express, { type Express } from 'express';
import { errorHandler } from './middlewares/errorHandler.ts';
import { requestIdMiddleware } from './middlewares/requestId.ts';
import { requestLoggerMiddleware } from './middlewares/requestLogger.ts';
import { securityHeadersMiddleware } from './middlewares/securityHeaders.ts';
import apiRouter from './routes/index.ts';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(requestIdMiddleware);
  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '1mb' }));
  app.use(requestLoggerMiddleware);

  // Primary API paths used by frontend (/api/*) and versioned alias (/api/v1/*)
  app.use('/api/v1', apiRouter);
  app.use('/api', apiRouter);

  app.use('/api', errorHandler);
  app.use('/api/v1', errorHandler);

  return app;
}
