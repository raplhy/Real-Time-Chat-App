import { Router } from 'express';
import { getHealth } from '../controllers/healthController';
import { authRouter } from './authRoutes';
import { roomRouter } from './roomRoutes';

export const apiRouter = Router();

apiRouter.get('/health', getHealth);
apiRouter.use('/auth', authRouter);
apiRouter.use('/rooms', roomRouter);
