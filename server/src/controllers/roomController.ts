import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/AppError';
import * as roomService from '../services/roomService';

export async function listRooms(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rooms = await roomService.listRooms();
    res.status(200).json({ rooms });
  } catch (err) {
    next(err);
  }
}

export async function createRoom(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(new AppError(401, 'AUTH_REQUIRED', 'Authentication required'));
      return;
    }
    const room = await roomService.createRoom(
      req.body as roomService.CreateRoomInput,
      req.user.id
    );
    res.status(201).json({ room });
  } catch (err) {
    next(err);
  }
}
