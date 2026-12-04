# VALIDATION

All untrusted request inputs (`body`, `params`, `query`) are validated server-side in `server/validators/` before controllers invoke services.

- **Auth**:
  - `login`: `email` (trimmed, lowercased, valid email format), `password` (non-empty string, max 128 chars).
  - `reset-request`: `email` (valid email format).
  - `reset-confirm`: `token` (non-empty hex string), `newPassword` (min 8 chars, max 128 chars).
- **Admin Students**:
  - `create`: `studentCode` (trimmed uppercase, 2–32 chars, `[A-Z0-9-]`), `name` (2–100 chars), `classId` (non-empty).
  - `update`: optional `status` (`Active|Inactive`), `name` (2–100 chars), `classId`.
- **Admin Parents**:
  - `link`: `guardianName` (2–100 chars), `guardianEmail` (valid email), `studentId` (non-empty), `relationship` (optional, max 40 chars).
  - `updateLink`: `action` (`verify|revoke`), `reason` (optional string, max 240 chars).
- **Admin Teachers & Classes**:
  - `createTeacher`: `name` (2–100 chars), `email` (valid email), `classId`, `subject` (optional, max 80 chars).
  - `updateTeacher`: optional `active` (boolean), `assignClassId`, `subject`.
  - `createClass`: `name` (2–80 chars), `homeroomTeacherName` (2–100 chars), `sessionType`, `cutoffTime`.
  - `updateClass`: `active` (boolean).
- **Teacher Attendance**:
  - `submit`: `classId`, `date` (`YYYY-MM-DD`), optional `idempotencyKey` (max 100 chars), `entries` (non-empty array of `{ studentId, status: 'Present'|'Late'|'Absent' }`).
  - `correct`: `status` (`Present|Late|Absent`), `reason` (trimmed string, 3–300 chars), optional `expectedUpdatedAt`.
- **Reports**:
  - `adminReports`: `classId` (`All` or valid id), `range` (`nov-dec|nov|dec`).
  - `export`: `format` (`CSV|PDF`), `scopeLabel`, `rangeLabel`, `recordCount` (non-negative integer).
