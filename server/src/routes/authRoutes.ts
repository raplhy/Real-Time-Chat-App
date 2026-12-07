import { Router } from 'express';
import { demo, login, me, register } from '../controllers/authController';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { demoLoginSchema, loginSchema, registerSchema } from '../services/authService';

export const authRouter = Router();

authRouter.post('/register', validateBody(registerSchema), register);
authRouter.post('/login', validateBody(loginSchema), login);
authRouter.post('/demo', validateBody(demoLoginSchema), demo);
authRouter.get('/me', requireAuth, me);
