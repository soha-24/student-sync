import { Router } from 'express';
import * as healthController from '../controllers/healthController.ts';
import { ERROR_CODES } from '../constants/index.ts';
import { AppError } from '../utils/AppError.ts';
import adminRoutes from './adminRoutes.ts';
import authRoutes from './authRoutes.ts';
import parentRoutes from './parentRoutes.ts';
import teacherRoutes from './teacherRoutes.ts';

const apiRouter = Router();

apiRouter.get('/health', healthController.health);
apiRouter.use('/auth', authRoutes);
apiRouter.use('/admin', adminRoutes);
apiRouter.use('/teacher', teacherRoutes);
apiRouter.use('/parent', parentRoutes);

apiRouter.use((_req, _res, next) => {
  next(new AppError(404, 'API endpoint not found.', ERROR_CODES.NOT_FOUND));
});

export default apiRouter;
