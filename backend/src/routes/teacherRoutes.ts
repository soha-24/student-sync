import { Router } from 'express';
import * as teacherController from '../controllers/teacherController.ts';
import { requireAuth, requireRole } from '../middlewares/auth.ts';
import { validateRequest } from '../middlewares/validate.ts';
import {
  validateCorrectAttendance,
  validateSubmitAttendance,
} from '../validators/index.ts';

const router = Router();

router.use(requireAuth, requireRole('teacher', 'admin'));

router.get('/classes', teacherController.listClasses);
router.get('/roster', teacherController.getRoster);
router.post(
  '/attendance',
  validateRequest(validateSubmitAttendance),
  teacherController.submitAttendance,
);
router.get('/history', teacherController.history);
router.patch(
  '/attendance/:recordId',
  validateRequest(validateCorrectAttendance),
  teacherController.correctAttendance,
);
router.get('/reports', teacherController.reports);

export default router;
