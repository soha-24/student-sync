import crypto from 'node:crypto';
import type { AuditEvent } from '../types/index.ts';
import { getRepository } from '../config/database.ts';

export async function recordAudit(
  event: Omit<AuditEvent, 'id' | 'timestamp'>,
): Promise<AuditEvent> {
  const repo = getRepository();
  return repo.appendAuditEvent({
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    ...event,
  });
}

export async function listAuditEvents(tenantId: string): Promise<AuditEvent[]> {
  return getRepository().listAuditEvents(tenantId);
}
