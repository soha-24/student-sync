# TESTING STRATEGY

## Runner
Node built-in test runner (`node:test`) executed via `tsx --test` (`npm test`).

## Test Suites
1. **Unit Tests (`tests/unit/`)**:
   - Password hashing & verification (`scrypt` + `timingSafeEqual`)
   - Token creation, expiry, tampering rejection, and `jti` revocation
   - Validators (auth, student, guardian link, attendance submission/correction)
   - Calendar rules (weekend/future date rejection) and attendance rate calculations
2. **Integration Tests (`tests/integration/`)**:
   - Auth lifecycle: login, `/api/auth/me`, logout token revocation, deactivated user rejection, password reset request + confirm
   - Authorization boundaries:
     - Teacher denied on `/api/admin/*` (`403`) and unassigned class rosters/submissions/reports (`403`)
     - Parent denied on unlinked students (`403`) and immediately after guardian link revocation (`403`)
   - Attendance integrity:
     - Incomplete roster rejected (`400`)
     - Idempotent retry with same `idempotencyKey` returns `200` without duplicate records
     - Duplicate submission for same class/date without idempotency key returns `409`
     - Post-submission correction requires reason, rejects stale `expectedUpdatedAt` (`409`), logs `ATTENDANCE_CORRECTED` audit event
   - Notification outbox:
     - Absence creates deduplicated notification for `Activated` parent
     - Outbox failure never rolls back saved attendance
   - Reports & Admin CRUD:
     - Duplicate `studentCode` rejected (`409`)
     - Student transfer preserves historical class attribution
     - Report totals reconcile with saved attendance records
