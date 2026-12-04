import http from 'node:http';
import { Socket } from 'node:net';
import { PassThrough } from 'node:stream';
import type { Express } from 'express';
import { createApp } from '../../src/app.ts';
import { setRepository } from '../../src/config/database.ts';
import { authRateLimiter } from '../../src/middlewares/rateLimit.ts';
import { JsonRepository } from '../../src/repositories/jsonRepository.ts';

export interface TestResponse {
  status: number;
  headers: http.OutgoingHttpHeaders;
  body: any;
  text: string;
}

export function resetTestRepo(): JsonRepository {
  authRateLimiter.reset();
  const repo = new JsonRepository(null); // Pure in-memory seeded repo
  setRepository(repo);
  return repo;
}

export function createTestApp(): Express {
  return createApp();
}

export async function requestApp(
  app: Express,
  method: string,
  url: string,
  options?: {
    body?: unknown;
    token?: string;
    headers?: Record<string, string>;
  },
): Promise<TestResponse> {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    const req = new http.IncomingMessage(socket);
    req.method = method.toUpperCase();
    req.url = url;
    req.headers = {
      host: 'localhost',
      ...(options?.headers || {}),
    };
    if (options?.token) {
      req.headers.authorization = `Bearer ${options.token}`;
    }

    let rawBody = '';
    if (options?.body !== undefined) {
      rawBody = JSON.stringify(options.body);
      req.headers['content-type'] = 'application/json';
      req.headers['content-length'] = Buffer.byteLength(rawBody).toString();
    }

    const resStream = new PassThrough();
    const chunks: Buffer[] = [];
    resStream.on('data', (chunk) => chunks.push(Buffer.from(chunk)));

    const res = new http.ServerResponse(req);
    res.assignSocket(resStream as unknown as Socket);

    // Capture raw body written via ServerResponse
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    const bodyChunks: Buffer[] = [];

    res.write = ((chunk: any, ...rest: any[]) => {
      if (chunk) bodyChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      return origWrite(chunk, ...rest);
    }) as typeof res.write;

    res.end = ((chunk?: any, ...rest: any[]) => {
      if (chunk && typeof chunk !== 'function') {
        bodyChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      const result = origEnd(chunk, ...rest);
      const text = Buffer.concat(bodyChunks).toString('utf-8');
      let parsed: any = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = text;
      }
      resolve({
        status: res.statusCode,
        headers: res.getHeaders(),
        body: parsed,
        text,
      });
      return result;
    }) as typeof res.end;

    res.on('error', reject);
    app(req, res);

    if (rawBody) {
      req.push(rawBody);
    }
    req.push(null);
  });
}
