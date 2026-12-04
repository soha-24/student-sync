import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ERROR_CODES } from '../constants/index.ts';
import { AppError, type FieldError } from '../utils/AppError.ts';

export type ValidatorFn = (req: Request) => FieldError[];

export function validateRequest(validator: ValidatorFn): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const errors = validator(req);
    if (errors.length > 0) {
      next(new AppError(400, errors[0].message, ERROR_CODES.VALIDATION_ERROR, errors));
      return;
    }
    next();
  };
}
