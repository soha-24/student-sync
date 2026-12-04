import { Router } from 'express';
import * as authController from '../controllers/authController.ts';
import { requireAuth } from '../middlewares/auth.ts';
import { authRateLimiter } from '../middlewares/rateLimit.ts';
import { validateRequest } from '../middlewares/validate.ts';
import {
  validateLogin,
  validateResetConfirm,
  validateResetRequest,
} from '../validators/index.ts';

const router = Router();

router.post('/login', authRateLimiter, validateRequest(validateLogin), authController.login);
router.post('/logout', requireAuth, authController.logout);
router.get('/me', requireAuth, authController.me);
router.post(
  '/reset-request',
  authRateLimiter,
  validateRequest(validateResetRequest),
  authController.resetRequest,
);
router.post(
  '/reset-confirm',
  authRateLimiter,
  validateRequest(validateResetConfirm),
  authController.resetConfirm,
);

export default router;
