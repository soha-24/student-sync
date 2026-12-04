import assert from 'node:assert/strict';
import test from 'node:test';
import { processPendingOutboxEvents } from '../../src/jobs/outboxWorker.ts';
import { createTestApp, requestApp, resetTestRepo } from '../helpers/testApp.ts';

async function signInAs(app: ReturnType<typeof createTestApp>, email: string) {
  const res = await requestApp(app, 'POST', '/api/auth/login', {
    body: { email, password: 'schoolsync2026' },
  });
  assert.equal(res.status, 200);
  return res.body.token as string;
}

test('health endpoint returns ok and dbMode', async () => {
  resetTestRepo();
  const app = createTestApp();
  const res = await requestApp(app, 'GET', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.dbMode, 'json');
});

test('authentication lifecycle: login, me, logout revocation, and deactivated user rejection', async () => {
  const repo = resetTestRepo();
  const app = createTestApp();

  const badLogin = await requestApp(app, 'POST', '/api/auth/login', {
    body: { email: 'p.kapoor@schoolsync.edu', password: 'wrongpassword' },
  });
  assert.equal(badLogin.status, 401);
  assert.equal(badLogin.body.success, false);
  assert.ok(badLogin.body.error);

  const token = await signInAs(app, 'm.vance@schoolsync.edu');
  const meRes = await requestApp(app, 'GET', '/api/auth/me', { token });
  assert.equal(meRes.status, 200);
  assert.equal(meRes.body.user.role, 'teacher');
  assert.equal((meRes.body.user as any).passwordHash, undefined);

  const logoutRes = await requestApp(app, 'POST', '/api/auth/logout', { token });
  assert.equal(logoutRes.status, 200);

  const afterLogout = await requestApp(app, 'GET', '/api/auth/me', { token });
  assert.equal(afterLogout.status, 401);

  // Deactivated user cannot log in or reuse active token
  const token2 = await signInAs(app, 'd.okafor@schoolsync.edu');
  await repo.updateUser('schoolsync', 'usr-teacher-2', { active: false });
  const afterDeactivate = await requestApp(app, 'GET', '/api/auth/me', { token: token2 });
  assert.equal(afterDeactivate.status, 401);
});

test('RBAC and object-level authorization enforce role, class assignment, and guardian link boundaries', async () => {
  resetTestRepo();
  const app = createTestApp();

  const teacherToken = await signInAs(app, 'm.vance@schoolsync.edu');
  const parentToken = await signInAs(app, 'j.lin@schoolsync-family.org');
  const adminToken = await signInAs(app, 'p.kapoor@schoolsync.edu');

  // Teacher cannot hit admin routes
  const teacherAdmin = await requestApp(app, 'GET', '/api/admin/students', { token: teacherToken });
  assert.equal(teacherAdmin.status, 403);

  // Teacher cannot access unassigned class roster (cls-6b belongs to David Okafor)
  const unassignedRoster = await requestApp(
    app,
    'GET',
    '/api/teacher/roster?classId=cls-6b&date=2026-12-02',
    { token: teacherToken },
  );
  assert.equal(unassignedRoster.status, 403);

  // Parent cannot access unlinked student (stu-1042 belongs to Meera Sharma)
  const crossParent = await requestApp(
    app,
    'GET',
    '/api/parent/overview?studentId=stu-1042',
    { token: parentToken },
  );
  assert.equal(crossParent.status, 403);

  // Revoking guardian link blocks parent access on next request (BR-006)
  const revokeRes = await requestApp(app, 'PATCH', '/api/admin/parents/link/lnk-2', {
    token: adminToken,
    body: { action: 'revoke', reason: 'Custody update' },
  });
  assert.equal(revokeRes.status, 200);

  const afterRevoke = await requestApp(
    app,
    'GET',
    '/api/parent/overview?studentId=stu-1215',
    { token: parentToken },
  );
  assert.equal(afterRevoke.status, 403);
});

test('attendance submission enforces complete roster, idempotency, duplicate prevention, corrections, and notifications', async () => {
  resetTestRepo();
  const app = createTestApp();

  const teacherToken = await signInAs(app, 'm.vance@schoolsync.edu');
  const parentToken = await signInAs(app, 'j.lin@schoolsync-family.org');

  // Teacher 4 (Claire Bennett) has cls-3a pending for 2026-12-02 (Leo Lin stu-1215 + Noah Carter stu-1220)
  const claireToken = await signInAs(app, 'c.bennett@schoolsync.edu');

  // Incomplete submission (missing stu-1220) fails with 400
  const incomplete = await requestApp(app, 'POST', '/api/teacher/attendance', {
    token: claireToken,
    body: {
      classId: 'cls-3a',
      date: '2026-12-02',
      idempotencyKey: 'idem-3a-incomplete',
      entries: [{ studentId: 'stu-1215', status: 'Present' }],
    },
  });
  assert.equal(incomplete.status, 400);

  // Complete submission with Leo Lin Absent triggers absence notification for Jennifer Lin
  const submit = await requestApp(app, 'POST', '/api/teacher/attendance', {
    token: claireToken,
    body: {
      classId: 'cls-3a',
      date: '2026-12-02',
      idempotencyKey: 'idem-3a-valid',
      entries: [
        { studentId: 'stu-1215', status: 'Absent' },
        { studentId: 'stu-1220', status: 'Present' },
      ],
    },
  });
  assert.equal(submit.status, 201);
  assert.equal(submit.body.savedCount, 2);

  // Idempotent retry returns 200 with idempotent: true and creates no duplicate
  const retry = await requestApp(app, 'POST', '/api/teacher/attendance', {
    token: claireToken,
    body: {
      classId: 'cls-3a',
      date: '2026-12-02',
      idempotencyKey: 'idem-3a-valid',
      entries: [
        { studentId: 'stu-1215', status: 'Absent' },
        { studentId: 'stu-1220', status: 'Present' },
      ],
    },
  });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.idempotent, true);

  // Duplicate submission without matching idempotencyKey fails with 409
  const duplicate = await requestApp(app, 'POST', '/api/teacher/attendance', {
    token: claireToken,
    body: {
      classId: 'cls-3a',
      date: '2026-12-02',
      idempotencyKey: 'idem-3a-other',
      entries: [
        { studentId: 'stu-1215', status: 'Present' },
        { studentId: 'stu-1220', status: 'Present' },
      ],
    },
  });
  assert.equal(duplicate.status, 409);

  // Parent sees newly generated absence notification
  await processPendingOutboxEvents();
  const notifs = await requestApp(app, 'GET', '/api/parent/notifications', { token: parentToken });
  assert.equal(notifs.status, 200);
  assert.ok(notifs.body.notifications.some((n: any) => n.studentId === 'stu-1215' && n.date === '2026-12-02'));

  // Correction requires reason and supports optimistic concurrency version check
  const historyRes = await requestApp(
    app,
    'GET',
    '/api/teacher/history?classId=cls-3a&date=2026-12-02',
    { token: claireToken },
  );
  const leoRecord = historyRes.body.records.find((r: any) => r.studentId === 'stu-1215');
  assert.ok(leoRecord);

  const staleCorrection = await requestApp(
    app,
    'PATCH',
    `/api/teacher/attendance/${leoRecord.id}`,
    {
      token: claireToken,
      body: {
        status: 'Late',
        reason: 'Parent called office',
        expectedUpdatedAt: '1999-01-01T00:00:00Z',
      },
    },
  );
  assert.equal(staleCorrection.status, 409);

  const validCorrection = await requestApp(
    app,
    'PATCH',
    `/api/teacher/attendance/${leoRecord.id}`,
    {
      token: claireToken,
      body: {
        status: 'Late',
        reason: 'Parent called office',
        expectedUpdatedAt: leoRecord.updatedAt,
      },
    },
  );
  assert.equal(validCorrection.status, 200);
  assert.equal(validCorrection.body.record.status, 'Late');
  assert.equal(validCorrection.body.record.correctionCount, 1);

  // Unassigned teacher (Marcus Vance) cannot correct cls-3a record
  const forbiddenCorrection = await requestApp(
    app,
    'PATCH',
    `/api/teacher/attendance/${leoRecord.id}`,
    {
      token: teacherToken,
      body: { status: 'Present', reason: 'Unauthorized attempt' },
    },
  );
  assert.equal(forbiddenCorrection.status, 403);
});

test('admin CRUD validates duplicate student codes, preserves historical attribution, and logs audit events', async () => {
  resetTestRepo();
  const app = createTestApp();
  const adminToken = await signInAs(app, 'p.kapoor@schoolsync.edu');

  const dupStudent = await requestApp(app, 'POST', '/api/admin/students', {
    token: adminToken,
    body: { studentCode: 'OAK-1042', name: 'Duplicate Student', classId: 'cls-8a' },
  });
  assert.equal(dupStudent.status, 409);

  const createStudent = await requestApp(app, 'POST', '/api/admin/students', {
    token: adminToken,
    body: { studentCode: 'OAK-9901', name: 'Test Student', classId: 'cls-8a' },
  });
  assert.equal(createStudent.status, 201);

  // Transfer stu-1042 from cls-8a to cls-8b and verify historical records stay on Grade 8 — Section A
  const transfer = await requestApp(app, 'PATCH', '/api/admin/students/stu-1042', {
    token: adminToken,
    body: { classId: 'cls-8b' },
  });
  assert.equal(transfer.status, 200);
  assert.equal(transfer.body.student.classId, 'cls-8b');

  const parentToken = await signInAs(app, 'm.sharma@schoolsync-family.org');
  const overview = await requestApp(app, 'GET', '/api/parent/overview', { token: parentToken });
  assert.equal(overview.status, 200);
  assert.ok(overview.body.history.every((r: any) => r.className === 'Grade 8 — Section A'));

  // Audit log captured creation and transfer
  const auditRes = await requestApp(app, 'GET', '/api/admin/audit', { token: adminToken });
  assert.equal(auditRes.status, 200);
  assert.ok(auditRes.body.events.some((e: any) => e.action === 'STUDENT_CREATED' && e.targetId === 'OAK-9901'));
  assert.ok(auditRes.body.events.some((e: any) => e.action === 'STUDENT_UPDATED' && e.targetId === 'OAK-1042'));
});

test('password reset flow issues single-use hashed token, rejects reuse, and updates password', async () => {
  const repo = resetTestRepo();
  const app = createTestApp();

  // Request reset for unknown email returns same generic message
  const unknownRes = await requestApp(app, 'POST', '/api/auth/reset-request', {
    body: { email: 'nobody@schoolsync.edu' },
  });
  assert.equal(unknownRes.status, 200);

  // Create valid single-use reset token via repo (simulating out-of-band link delivery)
  const { hashToken } = await import('../../src/utils/crypto.ts');
  const rawToken = 'reset-token-sample-123456';
  await repo.createPasswordResetToken({
    id: 'rst-test-1',
    tenantId: 'schoolsync',
    userId: 'usr-teacher-3',
    tokenHash: hashToken(rawToken),
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    createdAt: new Date().toISOString(),
  });

  const confirmRes = await requestApp(app, 'POST', '/api/auth/reset-confirm', {
    body: { token: rawToken, newPassword: 'NewSecurePassword2026' },
  });
  assert.equal(confirmRes.status, 200);

  // Token cannot be reused
  const reuseRes = await requestApp(app, 'POST', '/api/auth/reset-confirm', {
    body: { token: rawToken, newPassword: 'AnotherPassword2026' },
  });
  assert.equal(reuseRes.status, 400);

  // Login works with new password and fails with old password
  const oldLogin = await requestApp(app, 'POST', '/api/auth/login', {
    body: { email: 'h.morales@schoolsync.edu', password: 'schoolsync2026' },
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await requestApp(app, 'POST', '/api/auth/login', {
    body: { email: 'h.morales@schoolsync.edu', password: 'NewSecurePassword2026' },
  });
  assert.equal(newLogin.status, 200);
});

test('reports reconcile with attendance records, threshold alerts identify <85% students, and /api/v1 alias works', async () => {
  resetTestRepo();
  const app = createTestApp();
  const adminToken = await signInAs(app, 'p.kapoor@schoolsync.edu');

  const reportsRes = await requestApp(app, 'GET', '/api/v1/admin/reports?classId=cls-8a&range=nov-dec', {
    token: adminToken,
  });
  assert.equal(reportsRes.status, 200);
  assert.equal(reportsRes.body.threshold, 85);
  assert.equal(reportsRes.body.summaries.length, 1);
  const summary = reportsRes.body.summaries[0];
  assert.equal(summary.eligible, summary.present + summary.late + summary.absent);
  assert.ok(reportsRes.body.belowThreshold.some((s: any) => s.studentId === 'stu-1067'));

  // Guardian link creation is idempotent for already-activated link
  const idempotentLink = await requestApp(app, 'POST', '/api/admin/parents/link', {
    token: adminToken,
    body: {
      guardianName: 'Jennifer Lin',
      guardianEmail: 'j.lin@schoolsync-family.org',
      studentId: 'stu-1108',
      relationship: 'Mother',
    },
  });
  assert.equal(idempotentLink.status, 200);
  assert.equal(idempotentLink.body.idempotent, true);
});

test('admin dashboard, teachers, classes, student filters, teacher reports, and parent notification read-state work end to end', async () => {
  resetTestRepo();
  const app = createTestApp();
  const adminToken = await signInAs(app, 'p.kapoor@schoolsync.edu');

  // Admin dashboard & class roster inspection
  const dashRes = await requestApp(app, 'GET', '/api/admin/dashboard', { token: adminToken });
  assert.equal(dashRes.status, 200);
  assert.equal(dashRes.body.kpis.submittedClasses, 2);

  const inspectRes = await requestApp(app, 'GET', '/api/admin/class-roster/cls-8a', { token: adminToken });
  assert.equal(inspectRes.status, 200);
  assert.equal(inspectRes.body.classSection.id, 'cls-8a');

  // Student search filter
  const searchRes = await requestApp(app, 'GET', '/api/admin/students?search=maya&status=Active', {
    token: adminToken,
  });
  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.body.students.length, 1);
  assert.equal(searchRes.body.students[0].studentCode, 'OAK-1108');

  // Verify invited guardian link lnk-4 -> Tariq Hassan gains access to Nadia Hassan (stu-1067)
  const verifyRes = await requestApp(app, 'PATCH', '/api/admin/parents/link/lnk-4', {
    token: adminToken,
    body: { action: 'verify' },
  });
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.body.link.status, 'Activated');

  const tariqToken = await signInAs(app, 't.hassan@schoolsync-family.org');
  const tariqOverview = await requestApp(app, 'GET', '/api/parent/overview', { token: tariqToken });
  assert.equal(tariqOverview.status, 200);
  assert.equal(tariqOverview.body.selectedStudent.id, 'stu-1067');

  // Admin classes & teachers CRUD + duplicate conflict
  const createCls = await requestApp(app, 'POST', '/api/admin/classes', {
    token: adminToken,
    body: { name: 'Grade 4 — Section A', homeroomTeacherName: 'Hannah Morales' },
  });
  assert.equal(createCls.status, 201);

  const dupCls = await requestApp(app, 'POST', '/api/admin/classes', {
    token: adminToken,
    body: { name: 'Grade 4 — Section A', homeroomTeacherName: 'Hannah Morales' },
  });
  assert.equal(dupCls.status, 409);

  const createTeacher = await requestApp(app, 'POST', '/api/admin/teachers', {
    token: adminToken,
    body: {
      name: 'Nora Diaz',
      email: 'n.diaz@schoolsync.edu',
      classId: createCls.body.classSection.id,
      subject: 'Science',
    },
  });
  assert.equal(createTeacher.status, 201);

  const noraToken = await signInAs(app, 'n.diaz@schoolsync.edu');
  const noraClasses = await requestApp(app, 'GET', '/api/teacher/classes', { token: noraToken });
  assert.equal(noraClasses.status, 200);
  assert.equal(noraClasses.body.classes.length, 1);

  const noraReports = await requestApp(
    app,
    'GET',
    `/api/teacher/reports?classId=${createCls.body.classSection.id}`,
    { token: noraToken },
  );
  assert.equal(noraReports.status, 200);

  const noraForbiddenReport = await requestApp(
    app,
    'GET',
    '/api/teacher/reports?classId=cls-8a',
    { token: noraToken },
  );
  assert.equal(noraForbiddenReport.status, 403);

  // Admin export audit & parent notification mark read
  const exportRes = await requestApp(app, 'POST', '/api/admin/reports/export', {
    token: adminToken,
    body: { format: 'CSV', scopeLabel: 'All classes', rangeLabel: 'Nov 1 – Dec 2, 2026', recordCount: 10 },
  });
  assert.equal(exportRes.status, 200);
  assert.ok(exportRes.body.generatedAt);

  const jenniferToken = await signInAs(app, 'j.lin@schoolsync-family.org');
  const markReadRes = await requestApp(app, 'PATCH', '/api/parent/notifications/not-1/read', {
    token: jenniferToken,
  });
  assert.equal(markReadRes.status, 200);
  assert.equal(markReadRes.body.notification.read, true);

  const readAllRes = await requestApp(app, 'POST', '/api/parent/notifications/read-all', {
    token: jenniferToken,
  });
  assert.equal(readAllRes.status, 200);
});

test('auth login rate limiter returns 429 after threshold exceeded', async () => {
  resetTestRepo();
  const app = createTestApp();

  for (let i = 0; i < 25; i++) {
    const res = await requestApp(app, 'POST', '/api/auth/login', {
      body: { email: 'p.kapoor@schoolsync.edu', password: 'wrongpassword' },
    });
    assert.equal(res.status, 401);
  }

  const throttled = await requestApp(app, 'POST', '/api/auth/login', {
    body: { email: 'p.kapoor@schoolsync.edu', password: 'wrongpassword' },
  });
  assert.equal(throttled.status, 429);
  assert.equal(throttled.body.code, 'RATE_LIMITED');
});
