import type { ErrorCode } from '../constants/index.ts';

export interface FieldError {
  field: string;
  message: string;
}

export class AppError extends Error {
  status: number;
  code: ErrorCode;
  errors: FieldError[];

  constructor(
    status: number,
    message: string,
    code: ErrorCode,
    errors: FieldError[] = [],
  ) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}
