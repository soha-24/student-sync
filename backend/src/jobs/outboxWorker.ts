import crypto from 'node:crypto';
import type { AttendanceStatus, NotificationItem } from '../types/index.ts';
import { getRepository } from '../config/database.ts';
import { logger } from '../config/logger.ts';
import { OUTBOX_MAX_ATTEMPTS } from '../constants/index.ts';
import type { OutboxEvent } from '../models/domain.ts';
import { formatShortClass } from '../utils/strings.ts';

export async function enqueueAttendanceNotification(params: {
  tenantId: string;
  studentId: string;
  classId: string;
  date: string;
  status: AttendanceStatus;
  isCorrection: boolean;
}): Promise<void> {
  if (params.status !== 'Absent' && !params.isCorrection) return;

  const repo = getRepository();
  const eventType: OutboxEvent['eventType'] = params.isCorrection
    ? 'CORRECTION_UPDATE'
    : 'ABSENCE_ALERT';

  await repo.enqueueOutboxEvent({
    id: `out-${crypto.randomUUID().slice(0, 8)}`,
    tenantId: params.tenantId,
    eventType,
    payload: {
      studentId: params.studentId,
      classId: params.classId,
      date: params.date,
      status: params.status,
      isCorrection: params.isCorrection,
    },
    status: 'pending',
    attempts: 0,
    nextAttemptAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  });
}

export async function processOutboxEvent(event: OutboxEvent): Promise<void> {
  const repo = getRepository();
  const { tenantId, eventType, payload } = event;

  const student = await repo.findStudentById(tenantId, payload.studentId);
  const cls = await repo.findClassById(tenantId, payload.classId);
  if (!student || !cls) {
    await repo.updateOutboxEvent(event.id, {
      status: 'dead_letter',
      attempts: event.attempts + 1,
      lastError: 'Student or class record not found.',
    });
    return;
  }

  const activeLinks = await repo.listGuardianLinks(tenantId, {
    studentId: student.id,
    status: 'Activated',
  });

  const shortClass = formatShortClass(cls.name);

  for (const link of activeLinks) {
    if (!payload.isCorrection) {
      const existing = await repo.findDuplicateNotification(
        tenantId,
        link.guardianId,
        student.id,
        payload.date,
        eventType,
      );
      if (existing) continue;
    }

    const notification: NotificationItem = {
      id: `not-${crypto.randomUUID().slice(0, 8)}`,
      tenantId,
      recipientUserId: link.guardianId,
      studentId: student.id,
      studentName: student.name,
      className: cls.name,
      date: payload.date,
      title: payload.isCorrection ? 'Attendance updated' : 'Absence alert',
      message: payload.isCorrection
        ? `${student.name}'s attendance for Grade ${shortClass} ${cls.sessionType} on ${payload.date} was updated to ${payload.status}.`
        : `${student.name} was marked Absent for Grade ${shortClass} ${cls.sessionType}.`,
      guidance: payload.isCorrection
        ? 'Review your child’s updated attendance history for confirmation.'
        : 'Contact the school office if this absence was unplanned.',
      type: eventType,
      read: false,
      deliveryStatus: 'Delivered',
      createdAt: new Date().toISOString(),
    };

    await repo.createNotification(notification);
  }

  await repo.updateOutboxEvent(event.id, {
    status: 'processed',
    attempts: event.attempts + 1,
    processedAt: new Date().toISOString(),
  });
}

export async function processPendingOutboxEvents(): Promise<number> {
  const repo = getRepository();
  const pending = await repo.listPendingOutboxEvents(new Date().toISOString(), 25);
  let processed = 0;

  for (const event of pending) {
    try {
      await processOutboxEvent(event);
      processed += 1;
    } catch (err) {
      const nextAttempts = event.attempts + 1;
      const isDead = nextAttempts >= OUTBOX_MAX_ATTEMPTS;
      const backoffMs = Math.min(60_000, 1000 * 2 ** nextAttempts);
      await repo.updateOutboxEvent(event.id, {
        status: isDead ? 'dead_letter' : 'failed',
        attempts: nextAttempts,
        nextAttemptAt: new Date(Date.now() + backoffMs).toISOString(),
        lastError: err instanceof Error ? err.message : 'Outbox delivery failed',
      });
      logger.warn('Outbox event processing failed', {
        eventId: event.id,
        tenantId: event.tenantId,
        attempts: nextAttempts,
        deadLetter: isDead,
      });
    }
  }

  return processed;
}

let workerTimer: NodeJS.Timeout | null = null;

export function startOutboxWorker(intervalMs = 5000): void {
  if (workerTimer) return;
  workerTimer = setInterval(() => {
    void processPendingOutboxEvents().catch((err) => {
      logger.error('Outbox worker loop error', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    });
  }, intervalMs);
  workerTimer.unref();
}

export function stopOutboxWorker(): void {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}
