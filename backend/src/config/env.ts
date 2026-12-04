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

function cleanEnvValue(value?: string): string {
  const trimmed = value?.trim() || '';
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function loadEnv(): EnvConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const authSecret = cleanEnvValue(process.env.AUTH_SECRET);

  if (nodeEnv === 'production' && authSecret.length < 32) {
    throw new Error('AUTH_SECRET must be configured with at least 32 characters in production.');
  }

  const parsedPort = Number(process.env.PORT);
  return {
    nodeEnv,
    port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000,
    hasExplicitPort: Boolean(process.env.PORT),
    authSecret: authSecret || DEV_EPHEMERAL_SECRET,
    mongodbUri: cleanEnvValue(process.env.MONGODB_URI) || cleanEnvValue(process.env.MONGO_URL),
    corsOrigin: cleanEnvValue(process.env.CORS_ORIGIN),
    logLevel: cleanEnvValue(process.env.LOG_LEVEL) || (nodeEnv === 'test' ? 'error' : 'info'),
    disableHmr: process.env.DISABLE_HMR === 'true',
    schoolDateMax: cleanEnvValue(process.env.SCHOOL_DATE_MAX) || '2026-12-03',
  };
}

export const env = loadEnv();
