import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/AppError';
import * as authService from '../services/authService';

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(201).json(await authService.register(req.body as authService.RegisterInput));
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await authService.login(req.body as authService.LoginInput));
  } catch (err) {
    next(err);
  }
}

export async function demo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { account } = req.body as { account: authService.DemoAccount };
    res.status(200).json(await authService.demoLogin(account));
  } catch (err) {
    next(err);
  }
}

export function me(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    next(new AppError(401, 'AUTH_REQUIRED', 'Authentication required'));
    return;
  }
  res.status(200).json({ user: req.user });
}
