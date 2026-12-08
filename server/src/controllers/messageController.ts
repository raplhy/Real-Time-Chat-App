import type { NextFunction, Request, Response } from 'express';
import * as messageService from '../services/messageService';

export async function getRoomMessages(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { limit } = req.query as unknown as messageService.GetRoomMessagesQuery;
    const result = await messageService.getRoomMessages(req.params.roomId, { limit });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
