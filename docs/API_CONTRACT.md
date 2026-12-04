# API CONTRACT

Base paths: `/api` (primary for frontend) and `/api/v1` (versioned alias).

## Common Error Response
```json
{
  "success": false,
  "message": "Human-readable message",
  "error": "Human-readable message",
  "code": "ERROR_CODE",
  "errors": [{ "field": "email", "message": "Required" }]
}
```
*(Both `error` and `message` are included for compatibility with `src/lib/api.ts` and API clients.)*

---

## Health
### `GET /api/health`
- **Auth**: Public
- **Response (`200`)**: `{ ok: true, dbMode: "mongodb" | "json", timestamp }`

---

## Authentication (`/api/auth`)
### `POST /api/auth/login`
- **Auth**: Public (rate-limited: 25/min per IP)
- **Request**: `{ email: string, password: string }`
- **Response (`200`)**: `{ user: UserAccount, token: string, tenant }`
- **Errors**: `400` validation, `401` invalid credentials, `403` deactivated account, `429` rate limit

### `POST /api/auth/logout`
- **Auth**: Authenticated (`Bearer` or cookie)
- **Response (`200`)**: `{ ok: true }` (revokes token `jti`, clears cookie)

### `GET /api/auth/me`
- **Auth**: Authenticated
- **Response (`200`)**: `{ user: UserAccount, tenant }`

### `POST /api/auth/reset-request`
- **Auth**: Public (rate-limited)
- **Request**: `{ email: string }`
- **Response (`200`)**: `{ ok: true, message: string }` (issues single-use 15m token internally; generic response)

### `POST /api/auth/reset-confirm`
- **Auth**: Public (rate-limited)
- **Request**: `{ token: string, newPassword: string }`
- **Response (`200`)**: `{ ok: true, message: string }`
- **Errors**: `400` invalid/expired token or weak password

---

## Admin (`/api/admin`) — Auth: Authenticated + Role `admin`
### `GET /api/admin/dashboard`
- **Response (`200`)**: `{ date, cutoffTime, kpis: { coveragePct, submittedClasses, totalClasses, activeStudents, presentToday, pendingRosters, unlinkedGuardians }, classStatuses }`

### `GET /api/admin/class-roster/:classId?date=YYYY-MM-DD`
- **Response (`200`)**: `{ classSection, date, session, roster, records }` (`404` if class missing)

### `GET /api/admin/students`
- **Query (optional)**: `search`, `classId`, `status`
- **Response (`200`)**: `{ students, classes }`

### `POST /api/admin/students`
- **Request**: `{ studentCode, name, classId }`
- **Response (`201`)**: `{ student }` (`409` duplicate `studentCode`, `404` class missing)

### `PATCH /api/admin/students/:id`
- **Request**: `{ status?: "Active" | "Inactive", name?: string, classId?: string }`
- **Response (`200`)**: `{ student }`

### `GET /api/admin/parents`
- **Response (`200`)**: `{ links, students }`

### `POST /api/admin/parents/link`
- **Request**: `{ guardianName, guardianEmail, studentId, relationship? }`
- **Response (`201` or `200` idempotent)**: `{ link, idempotent?: true }` (`409` if email belongs to staff/admin)

### `PATCH /api/admin/parents/link/:id`
- **Request**: `{ action: "verify" | "revoke", reason?: string }`
- **Response (`200`)**: `{ link }`

### `GET /api/admin/teachers`
- **Response (`200`)**: `{ teachers, classes }`

### `POST /api/admin/teachers`
- **Request**: `{ name, email, classId, subject? }`
- **Response (`201`)**: `{ teacher }` (`409` duplicate email)

### `PATCH /api/admin/teachers/:id`
- **Request**: `{ active?: boolean, assignClassId?: string, subject?: string }`
- **Response (`200`)**: `{ teacher }`

### `GET /api/admin/classes`
- **Response (`200`)**: `{ classes, teachers }`

### `POST /api/admin/classes`
- **Request**: `{ name, homeroomTeacherName, sessionType?, cutoffTime? }`
- **Response (`201`)**: `{ classSection }` (`409` duplicate class in academic year)

### `PATCH /api/admin/classes/:id`
- **Request**: `{ active?: boolean }`
- **Response (`200`)**: `{ classSection }`

### `GET /api/admin/reports?classId=All&range=nov-dec|nov|dec`
- **Response (`200`)**: `{ threshold, classes, summaries, belowThreshold, totalRecords }`

### `POST /api/admin/reports/export`
- **Request**: `{ format, scopeLabel, rangeLabel, recordCount }`
- **Response (`200`)**: `{ ok: true, generatedAt }`

### `GET /api/admin/audit`
- **Response (`200`)**: `{ events }`

---

## Teacher (`/api/teacher`) — Auth: Authenticated + Role `teacher` or `admin`
### `GET /api/teacher/classes`
- **Response (`200`)**: `{ date, cutoffTime, classes }` (scoped to active assignments for teacher)

### `GET /api/teacher/roster?classId=...&date=YYYY-MM-DD`
- **Response (`200`)**: `{ classSection, date, calendarError, submitted, session, roster }` (`403` if unassigned teacher)

### `POST /api/teacher/attendance`
- **Request**: `{ classId, date, idempotencyKey?, entries: [{ studentId, status }] }`
- **Response (`201` or `200` idempotent)**: `{ session, savedCount, idempotent?: true }`
- **Errors**: `400` calendar/missing students, `403` unassigned class, `409` already submitted

### `GET /api/teacher/history?classId=All&date=YYYY-MM-DD`
- **Response (`200`)**: `{ records, classes }` (scoped to assigned classes)

### `PATCH /api/teacher/attendance/:recordId`
- **Request**: `{ status: "Present" | "Late" | "Absent", reason: string, expectedUpdatedAt?: string }`
- **Response (`200`)**: `{ record }` (`403` unassigned, `409` stale version if `expectedUpdatedAt` mismatches)

### `GET /api/teacher/reports?classId=...`
- **Response (`200`)**: `{ classes, selectedClassId, rows, threshold }` (`403` if unassigned `classId`)

---

## Parent (`/api/parent`) — Auth: Authenticated + Role `parent`
### `GET /api/parent/overview?studentId=...&month=nov-dec|oct`
- **Response (`200`)**: `{ date, cutoffTime, linkedStudents, selectedStudent, todayStatus, summary, history, notifications, unreadNotificationsCount }`
- **Errors**: `403` if `studentId` is not actively linked to authenticated parent

### `GET /api/parent/notifications`
- **Response (`200`)**: `{ notifications, unreadCount }`

### `PATCH /api/parent/notifications/:id/read`
- **Response (`200`)**: `{ notification }` (`404` if not owned by authenticated parent)

### `POST /api/parent/notifications/read-all`
- **Response (`200`)**: `{ ok: true }`
