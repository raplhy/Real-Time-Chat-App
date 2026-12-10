import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/AppError';
import * as messageService from '../services/messageService';

export async function getRoomMessages(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = messageService.getRoomMessagesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors as Record<
        string,
        string[] | undefined
      >;
      const details: Record<string, string[]> = {};
      for (const [key, messages] of Object.entries(fieldErrors)) {
        if (messages && messages.length > 0) details[key] = messages;
      }
      throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', details);
    }

    const { limit, beforeCursor, afterCursor } = parsed.data;
    const result = await messageService.getRoomMessages(req.params.roomId, {
      limit: limit ?? 30,
      beforeCursor,
      afterCursor,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
