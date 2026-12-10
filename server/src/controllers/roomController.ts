import type { NextFunction, Request, Response } from 'express';
import { getPresenceStore, getSocketServer } from '../app';
import { AppError } from '../lib/AppError';
import * as roomService from '../services/roomService';

export async function listRooms(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const presenceStore = getPresenceStore(req.app);
    const rooms = await roomService.listRooms(presenceStore?.getAllRoomCounts());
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
    const io = getSocketServer(req.app);
    io?.emit('room:created', { room });
    res.status(201).json({ room });
  } catch (err) {
    next(err);
  }
}
