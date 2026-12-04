# SECURITY

- **Authentication**: HMAC-SHA256 signed tokens (`AUTH_SECRET` from env; ephemeral random fallback in dev only, required in production). Delivered in `Authorization: Bearer` header and `HttpOnly; SameSite=Lax` cookie (`Secure` in production).
- **Token Revocation & Live Status**: Every protected request verifies signature, expiry, `revokedTokens` (`jti`), and queries the active user record (`active === true`, matching `tenantId`).
- **Password Hashing**: `crypto.scryptSync` with 16-byte random salt (`salt:hexDerivedKey`) and `crypto.timingSafeEqual`. Never return `passwordHash` (always stripped via `sanitizeUser`).
- **Password Reset**: Reset tokens are 32-byte random hex tokens, stored only as SHA-256 hashes, single-use, 15-minute TTL.
- **Authorization (RBAC + Object-Level)**:
  - `requireRole(...)` enforces role permissions server-side and logs `AUTHORIZATION_DENIED` audit events on violation.
  - Teachers are checked against active `TeacherAssignment` for `classId` on roster, submit, history, correction, and report endpoints.
  - Parents are checked against `Activated` `GuardianLink` on overview and notifications endpoints.
  - `tenantId` is always derived from `req.authUser.tenantId`.
- **Rate Limiting**: Per-IP sliding/fixed window rate limiting on `/api/auth/login` and `/api/auth/reset-*`, plus general API rate limiting.
- **HTTP Security Headers & CORS**: Security headers middleware (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-XSS-Protection: 0`, `Permissions-Policy`) and configurable `CORS_ORIGIN`.
- **Logging & Error Leakage**: Structured logger redacts `password`, `passwordHash`, `token`, `authorization`, `cookie`, and secrets. Production errors never expose stack traces or raw database internals.
