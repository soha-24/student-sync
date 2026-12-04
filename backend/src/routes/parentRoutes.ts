import { Router } from 'express';
import * as parentController from '../controllers/parentController.ts';
import { requireAuth, requireRole } from '../middlewares/auth.ts';

const router = Router();

router.use(requireAuth, requireRole('parent'));

router.get('/overview', parentController.overview);
router.get('/notifications', parentController.notifications);
router.patch('/notifications/:id/read', parentController.markNotificationRead);
router.post('/notifications/read-all', parentController.markAllNotificationsRead);

export default router;
