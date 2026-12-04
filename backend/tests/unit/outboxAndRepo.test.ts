import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setRepository } from '../../src/config/database.ts';
import {
  enqueueAttendanceNotification,
  processPendingOutboxEvents,
} from '../../src/jobs/outboxWorker.ts';
import { AttendanceSessionModel } from '../../src/models/mongooseSchemas.ts';
import { JsonRepository } from '../../src/repositories/jsonRepository.ts';

test('outbox worker retries transient failures and moves to dead_letter after max attempts', async () => {
  const repo = new JsonRepository(null);
  setRepository(repo);

  // Enqueue notification for a non-existent student so processing fails deterministically
  await enqueueAttendanceNotification({
    tenantId: 'schoolsync',
    studentId: 'stu-missing',
    classId: 'cls-8a',
    date: '2026-12-02',
    status: 'Absent',
    isCorrection: false,
  });

  await processPendingOutboxEvents();
  const events = await repo.listPendingOutboxEvents('2099-01-01T00:00:00Z');
  assert.equal(events.length, 0); // moved directly to dead_letter when student missing

  // Force a runtime throw in createNotification to verify exponential retry -> dead_letter
  const brokenRepo = new JsonRepository(null);
  brokenRepo.createNotification = async () => {
    throw new Error('Simulated downstream failure');
  };
  setRepository(brokenRepo);

  await enqueueAttendanceNotification({
    tenantId: 'schoolsync',
    studentId: 'stu-1108',
    classId: 'cls-6b',
    date: '2026-12-01',
    status: 'Absent',
    isCorrection: false,
  });

  await processPendingOutboxEvents();
  let pending = await brokenRepo.listPendingOutboxEvents('2099-01-01T00:00:00Z');
  assert.equal(pending.length, 1);
  assert.equal(pending[0].status, 'failed');
  assert.equal(pending[0].attempts, 1);

  // Fast-forward nextAttemptAt and exhaust remaining attempts
  await brokenRepo.updateOutboxEvent(pending[0].id, {
    nextAttemptAt: '2020-01-01T00:00:00Z',
  });
  await processPendingOutboxEvents();

  pending = await brokenRepo.listPendingOutboxEvents('2099-01-01T00:00:00Z');
  assert.equal(pending.length, 1);
  assert.equal(pending[0].attempts, 2);

  await brokenRepo.updateOutboxEvent(pending[0].id, {
    nextAttemptAt: '2020-01-01T00:00:00Z',
  });
  await processPendingOutboxEvents();

  // After 3 attempts, event is dead_letter and no longer eligible for retry
  pending = await brokenRepo.listPendingOutboxEvents('2099-01-01T00:00:00Z');
  assert.equal(pending.length, 0);
});

test('JsonRepository persists updates to disk and reloads cleanly across instances', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'schoolsync-test-'));
  const dbPath = path.join(tmpDir, 'db.json');

  try {
    const repo1 = new JsonRepository(dbPath);
    await repo1.createStudent({
      id: 'stu-disk-1',
      tenantId: 'schoolsync',
      studentCode: 'OAK-8888',
      name: 'Disk Persisted Student',
      classId: 'cls-8a',
      className: 'Grade 8 — Section A',
      status: 'Active',
      createdAt: '2026-12-04T00:00:00Z',
    });

    const repo2 = new JsonRepository(dbPath);
    const reloaded = await repo2.findStudentByCode('schoolsync', 'OAK-8888');
    assert.ok(reloaded);
    assert.equal(reloaded.name, 'Disk Persisted Student');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('AttendanceSessionModel uses partialFilterExpression instead of sparse for idempotencyKey index', () => {
  const indexes = AttendanceSessionModel.schema.indexes();
  const idemIndex = indexes.find(([fields]) => fields.tenantId === 1 && fields.idempotencyKey === 1);
  assert.ok(idemIndex);
  const [, options] = idemIndex;
  assert.equal(options.unique, true);
  assert.equal(options.sparse, undefined);
  assert.deepEqual(options.partialFilterExpression, { idempotencyKey: { $type: 'string' } });
});
