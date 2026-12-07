import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/AppError';
import { getUserById, verifyToken } from '../services/authService';

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization;
    const match = header ? /^Bearer\s+(\S+)$/i.exec(header) : null;
    if (!match) {
      throw new AppError(401, 'AUTH_REQUIRED', 'Authentication required');
    }
    const { sub } = verifyToken(match[1]);
    req.user = await getUserById(sub);
    next();
  } catch (err) {
    next(err);
  }
}
