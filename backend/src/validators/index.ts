import type { Request } from 'express';
import { ATTENDANCE_STATUSES } from '../constants/index.ts';
import type { FieldError } from '../utils/AppError.ts';
import { isValidIsoDate } from '../utils/dates.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function str(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

export function validateLogin(req: Request): FieldError[] {
  const email = str(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const errors: FieldError[] = [];
  if (!email || !EMAIL_RE.test(email)) {
    errors.push({ field: 'email', message: 'Email address and password are required.' });
  }
  if (!password || password.length > 128) {
    errors.push({ field: 'password', message: 'Email address and password are required.' });
  }
  return errors;
}

export function validateResetRequest(req: Request): FieldError[] {
  const email = str(req.body?.email).toLowerCase();
  if (!email || !EMAIL_RE.test(email)) {
    return [{ field: 'email', message: 'Please provide a valid email address.' }];
  }
  return [];
}

export function validateResetConfirm(req: Request): FieldError[] {
  const token = str(req.body?.token);
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  const errors: FieldError[] = [];
  if (!token) {
    errors.push({ field: 'token', message: 'Reset token is required.' });
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    errors.push({ field: 'newPassword', message: 'New password must be between 8 and 128 characters.' });
  }
  return errors;
}

export function validateCreateStudent(req: Request): FieldError[] {
  const studentCode = str(req.body?.studentCode);
  const name = str(req.body?.name);
  const classId = str(req.body?.classId);
  if (!studentCode || !name || !classId) {
    return [{ field: 'studentCode', message: 'Student ID, full name, and assigned class are required.' }];
  }
  const errors: FieldError[] = [];
  if (studentCode.length > 32 || !/^[A-Za-z0-9-]+$/.test(studentCode)) {
    errors.push({ field: 'studentCode', message: 'Student ID must use 1–32 alphanumeric or hyphen characters.' });
  }
  if (name.length < 2 || name.length > 100) {
    errors.push({ field: 'name', message: 'Student full name must be between 2 and 100 characters.' });
  }
  return errors;
}

export function validateUpdateStudent(req: Request): FieldError[] {
  const errors: FieldError[] = [];
  if (req.body?.status !== undefined && req.body.status !== 'Active' && req.body.status !== 'Inactive') {
    errors.push({ field: 'status', message: 'Status must be Active or Inactive.' });
  }
  if (req.body?.name !== undefined) {
    const name = str(req.body.name);
    if (name.length < 2 || name.length > 100) {
      errors.push({ field: 'name', message: 'Student full name must be between 2 and 100 characters.' });
    }
  }
  return errors;
}

export function validateLinkParent(req: Request): FieldError[] {
  const guardianName = str(req.body?.guardianName);
  const guardianEmail = str(req.body?.guardianEmail).toLowerCase();
  const studentId = str(req.body?.studentId);
  if (!guardianName || !guardianEmail || !studentId) {
    return [{ field: 'guardianEmail', message: 'Guardian name, email, and student selection are required.' }];
  }
  const errors: FieldError[] = [];
  if (!EMAIL_RE.test(guardianEmail)) {
    errors.push({ field: 'guardianEmail', message: 'Please provide a valid guardian email address.' });
  }
  if (guardianName.length < 2 || guardianName.length > 100) {
    errors.push({ field: 'guardianName', message: 'Guardian name must be between 2 and 100 characters.' });
  }
  return errors;
}

export function validateUpdateParentLink(req: Request): FieldError[] {
  const action = req.body?.action;
  if (action !== 'verify' && action !== 'revoke') {
    return [{ field: 'action', message: 'Invalid link action.' }];
  }
  return [];
}

export function validateCreateTeacher(req: Request): FieldError[] {
  const name = str(req.body?.name);
  const email = str(req.body?.email).toLowerCase();
  const classId = str(req.body?.classId);
  if (!name || !email || !classId) {
    return [{ field: 'email', message: 'Teacher name, email, and class assignment are required.' }];
  }
  const errors: FieldError[] = [];
  if (!EMAIL_RE.test(email)) {
    errors.push({ field: 'email', message: 'Please provide a valid teacher email address.' });
  }
  if (name.length < 2 || name.length > 100) {
    errors.push({ field: 'name', message: 'Teacher name must be between 2 and 100 characters.' });
  }
  return errors;
}

export function validateUpdateTeacher(req: Request): FieldError[] {
  const errors: FieldError[] = [];
  if (req.body?.active !== undefined && typeof req.body.active !== 'boolean') {
    errors.push({ field: 'active', message: 'active must be a boolean.' });
  }
  return errors;
}

export function validateCreateClass(req: Request): FieldError[] {
  const name = str(req.body?.name);
  const homeroomTeacherName = str(req.body?.homeroomTeacherName);
  if (!name || !homeroomTeacherName) {
    return [{ field: 'name', message: 'Class name and homeroom teacher are required.' }];
  }
  if (name.length < 2 || name.length > 80) {
    return [{ field: 'name', message: 'Class name must be between 2 and 80 characters.' }];
  }
  return [];
}

export function validateUpdateClass(req: Request): FieldError[] {
  if (req.body?.active !== undefined && typeof req.body.active !== 'boolean') {
    return [{ field: 'active', message: 'active must be a boolean.' }];
  }
  return [];
}

export function validateSubmitAttendance(req: Request): FieldError[] {
  const classId = str(req.body?.classId);
  const date = str(req.body?.date);
  if (!classId || !date) {
    return [{ field: 'classId', message: 'Class and attendance date are required.' }];
  }
  if (!isValidIsoDate(date)) {
    return [{ field: 'date', message: 'Attendance date must be in YYYY-MM-DD format.' }];
  }
  if (!Array.isArray(req.body?.entries)) {
    return [{ field: 'entries', message: 'Attendance entries must be an array.' }];
  }
  for (const item of req.body.entries) {
    if (!item || typeof item.studentId !== 'string' || !ATTENDANCE_STATUSES.includes(item.status)) {
      return [{ field: 'entries', message: 'Each attendance entry must include a studentId and valid status.' }];
    }
  }
  return [];
}

export function validateCorrectAttendance(req: Request): FieldError[] {
  const status = req.body?.status;
  const reason = str(req.body?.reason);
  if (!ATTENDANCE_STATUSES.includes(status)) {
    return [{ field: 'status', message: 'Valid status (Present, Late, or Absent) is required.' }];
  }
  if (reason.length < 3 || reason.length > 300) {
    return [{ field: 'reason', message: 'A clear reason for the correction is required.' }];
  }
  return [];
}
