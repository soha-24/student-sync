import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({
  path: [
    path.resolve(import.meta.dirname, '..', '..', '..', '.env'),
    path.resolve(process.cwd(), '.env'),
  ],
  quiet: true,
});

export interface EnvConfig {
  nodeEnv: string;
  port: number;
  hasExplicitPort: boolean;
  authSecret: string;
  mongodbUri: string;
  corsOrigin: string;
  logLevel: string;
  disableHmr: boolean;
  schoolDateMax: string;
}

const DEV_EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

export function loadEnv(): EnvConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const authSecret = process.env.AUTH_SECRET?.trim() || '';

  if (nodeEnv === 'production' && authSecret.length < 32) {
    throw new Error('AUTH_SECRET must be configured with at least 32 characters in production.');
  }

  const parsedPort = Number(process.env.PORT);
  return {
    nodeEnv,
    port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000,
    hasExplicitPort: Boolean(process.env.PORT),
    authSecret: authSecret || DEV_EPHEMERAL_SECRET,
    mongodbUri: process.env.MONGODB_URI?.trim() || process.env.MONGO_URL?.trim() || '',
    corsOrigin: process.env.CORS_ORIGIN?.trim() || '',
    logLevel: process.env.LOG_LEVEL?.trim() || (nodeEnv === 'test' ? 'error' : 'info'),
    disableHmr: process.env.DISABLE_HMR === 'true',
    schoolDateMax: process.env.SCHOOL_DATE_MAX?.trim() || '2026-12-03',
  };
}

export const env = loadEnv();
