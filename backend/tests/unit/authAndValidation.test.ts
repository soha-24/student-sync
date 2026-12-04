import assert from 'node:assert/strict';
import test from 'node:test';
import { loadEnv } from '../../src/config/env.ts';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySignedToken,
} from '../../src/utils/crypto.ts';
import {
  calculateAttendanceRate,
  validateAttendanceDate,
} from '../../src/utils/dates.ts';
import {
  validateCorrectAttendance,
  validateCreateStudent,
  validateLogin,
  validateSubmitAttendance,
} from '../../src/validators/index.ts';

test('scrypt password hashing verifies correct password and rejects wrong password', () => {
  const hash = hashPassword('MySecretPass123');
  assert.ok(hash.includes(':'));
  assert.equal(verifyPassword('MySecretPass123', hash), true);
  assert.equal(verifyPassword('WrongPass', hash), false);
  assert.equal(verifyPassword('MySecretPass123', 'malformed'), false);
});

test('signed session token verifies valid claims and rejects tampered payload', () => {
  const token = signSessionToken(
    {
      id: 'usr-1',
      tenantId: 'schoolsync',
      email: 'a@b.com',
      name: 'Test User',
      initials: 'TU',
      role: 'teacher',
      subtitle: 'Teacher',
      active: true,
      createdAt: '2026-01-01T00:00:00Z',
    },
    'unit-test-secret-0123456789abcdef',
  );
  const claims = verifySignedToken(token, 'unit-test-secret-0123456789abcdef');
  assert.equal(claims?.sub, 'usr-1');
  assert.equal(claims?.role, 'teacher');
  assert.equal(verifySignedToken(`${token}tampered`, 'unit-test-secret-0123456789abcdef'), null);
});

test('calendar validation blocks weekends and future dates while allowing valid school days', () => {
  assert.equal(validateAttendanceDate('2026-12-02', '2026-12-03'), null); // Wednesday
  assert.match(validateAttendanceDate('2026-11-28', '2026-12-03') || '', /weekend/i); // Saturday
  assert.match(validateAttendanceDate('2026-12-10', '2026-12-03') || '', /future/i);
  assert.match(validateAttendanceDate('invalid-date', '2026-12-03') || '', /valid/i);
});

test('attendance rate calculation handles zero eligible sessions safely', () => {
  assert.equal(calculateAttendanceRate(0, 0), 100);
  assert.equal(calculateAttendanceRate(19, 20), 95);
  assert.equal(calculateAttendanceRate(17, 22), 77.3);
});

test('validators catch invalid login, student, attendance submit, and correction inputs', () => {
  assert.ok(validateLogin({ body: { email: 'not-email', password: '' } } as any).length > 0);
  assert.equal(
    validateLogin({ body: { email: 'p.kapoor@schoolsync.edu', password: 'secret' } } as any).length,
    0,
  );

  assert.ok(
    validateCreateStudent({ body: { studentCode: 'OAK 1', name: 'A', classId: '' } } as any).length > 0,
  );
  assert.ok(
    validateSubmitAttendance({
      body: { classId: 'cls-8a', date: '2026-12-02', entries: [{ studentId: 's1', status: 'Excused' }] },
    } as any).length > 0,
  );
  assert.ok(
    validateCorrectAttendance({ body: { status: 'Late', reason: 'ok' } } as any).length > 0,
  );
});

test('loadEnv strips accidental surrounding quotes and supports MONGO_URL fallback', () => {
  const prevMongoUri = process.env.MONGODB_URI;
  const prevMongoUrl = process.env.MONGO_URL;
  try {
    delete process.env.MONGODB_URI;
    process.env.MONGO_URL = ' "mongodb+srv://user:pass@cluster.example.net/schoolsync" ';
    const cfg1 = loadEnv();
    assert.equal(cfg1.mongodbUri, 'mongodb+srv://user:pass@cluster.example.net/schoolsync');

    process.env.MONGODB_URI = "'mongodb+srv://user2:pass2@cluster.example.net/schoolsync'";
    const cfg2 = loadEnv();
    assert.equal(cfg2.mongodbUri, 'mongodb+srv://user2:pass2@cluster.example.net/schoolsync');
  } finally {
    if (prevMongoUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = prevMongoUri;
    if (prevMongoUrl === undefined) delete process.env.MONGO_URL;
    else process.env.MONGO_URL = prevMongoUrl;
  }
});
