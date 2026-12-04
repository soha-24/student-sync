import { Router } from 'express';
import * as adminController from '../controllers/adminController.ts';
import { requireAuth, requireRole } from '../middlewares/auth.ts';
import { validateRequest } from '../middlewares/validate.ts';
import {
  validateCreateClass,
  validateCreateStudent,
  validateCreateTeacher,
  validateLinkParent,
  validateUpdateClass,
  validateUpdateParentLink,
  validateUpdateStudent,
  validateUpdateTeacher,
} from '../validators/index.ts';

const router = Router();

router.use(requireAuth, requireRole('admin'));

router.get('/dashboard', adminController.dashboard);
router.get('/class-roster/:classId', adminController.classRoster);

router.get('/students', adminController.listStudents);
router.post('/students', validateRequest(validateCreateStudent), adminController.createStudent);
router.patch('/students/:id', validateRequest(validateUpdateStudent), adminController.updateStudent);

router.get('/parents', adminController.listParents);
router.post('/parents/link', validateRequest(validateLinkParent), adminController.linkParent);
router.patch(
  '/parents/link/:id',
  validateRequest(validateUpdateParentLink),
  adminController.updateParentLink,
);

router.get('/teachers', adminController.listTeachers);
router.post('/teachers', validateRequest(validateCreateTeacher), adminController.createTeacher);
router.patch('/teachers/:id', validateRequest(validateUpdateTeacher), adminController.updateTeacher);

router.get('/classes', adminController.listClasses);
router.post('/classes', validateRequest(validateCreateClass), adminController.createClass);
router.patch('/classes/:id', validateRequest(validateUpdateClass), adminController.updateClass);

router.get('/reports', adminController.reports);
router.post('/reports/export', adminController.exportReport);
router.get('/audit', adminController.audit);

export default router;
