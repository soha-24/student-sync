import { env } from './env.ts';

const REDACTED_KEYS = new Set([
  'password',
  'passwordhash',
  'newpassword',
  'token',
  'authorization',
  'cookie',
  'auth_secret',
  'secret',
  'mongodburi',
]);

const LEVEL_RANK: Record<string, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 99,
};

function currentRank(): number {
  return LEVEL_RANK[env.logLevel.toLowerCase()] ?? LEVEL_RANK.info;
}

export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => redactValue(item, depth + 1));

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactValue(val, depth + 1);
    }
  }
  return out;
}

function emit(level: 'debug' | 'info' | 'warn' | 'error', message: string, meta?: Record<string, unknown>) {
  if (LEVEL_RANK[level] < currentRank()) return;
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...(meta ? (redactValue(meta) as Record<string, unknown>) : {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => emit('debug', message, meta),
  info: (message: string, meta?: Record<string, unknown>) => emit('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => emit('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => emit('error', message, meta),
};
