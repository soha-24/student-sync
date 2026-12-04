import type { Request, Response } from 'express';
import { getRepository } from '../config/database.ts';

export function health(_req: Request, res: Response): void {
  const repo = getRepository();
  res.json({
    ok: true,
    dbMode: repo.mode,
    timestamp: new Date().toISOString(),
  });
}
