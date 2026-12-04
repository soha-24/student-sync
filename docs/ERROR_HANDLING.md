# ERROR HANDLING

## Standard Error Envelope
All API errors pass through centralized `errorHandler` middleware (`server/middlewares/errorHandler.ts`) and return:
```json
{
  "success": false,
  "message": "Human-readable error description",
  "error": "Human-readable error description",
  "code": "VALIDATION_ERROR",
  "requestId": "req-...",
  "errors": []
}
```
Note: `error` mirrors `message` so the existing frontend (`src/lib/api.ts`) continues reading `data.error` seamlessly.

## Error Codes & Status Mapping
- `400 BAD_REQUEST` / `VALIDATION_ERROR`: Invalid payload, missing required fields, school calendar violations, weak password.
- `401 UNAUTHORIZED`: Missing, invalid, expired, or revoked auth token, or invalid credentials.
- `403 FORBIDDEN`: Role mismatch, inactive account, unassigned teacher class, unlinked student access.
- `404 NOT_FOUND`: Requested entity does not exist within tenant scope.
- `409 CONFLICT`: Duplicate `studentCode`, duplicate email, duplicate class, duplicate attendance submission, or stale concurrency conflict.
- `429 RATE_LIMITED`: Auth/API rate limit exceeded.
- `500 INTERNAL_ERROR`: Unhandled exceptions (stack trace logged server-side only; generic message returned to client in production).
