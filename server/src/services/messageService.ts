import { Types } from 'mongoose';
import { z } from 'zod';
import { AppError } from '../lib/AppError';
import { Message, type MessageDoc } from '../models/Message';
import type { MessageDTO } from '../types/contracts';
import { findRoomOrThrow } from './roomService';

export const getRoomMessagesQuerySchema = z.object({
  limit: z
    .string()
    .regex(/^\d+$/, 'Limit must be an integer between 1 and 100')
    .transform((v) => Number(v))
    .refine((n) => Number.isInteger(n) && n >= 1 && n <= 100, {
      message: 'Limit must be an integer between 1 and 100',
    })
    .optional(),
});

export type GetRoomMessagesQuery = z.infer<typeof getRoomMessagesQuerySchema>;

type MessageLike = Pick<
  MessageDoc,
  'roomId' | 'clientMessageId' | 'senderId' | 'senderSnapshot' | 'content' | 'createdAt'
> & {
  _id: Types.ObjectId;
};

export interface MessagesPageResult {
  messages: MessageDTO[];
  hasMore: boolean;
  nextCursor: string | null;
}

export function toMessageDTO(doc: MessageLike): MessageDTO {
  const id = doc._id.toString();
  const createdAt = new Date(doc.createdAt).toISOString();
  return {
    id,
    roomId: doc.roomId.toString(),
    clientMessageId: doc.clientMessageId,
    sender: {
      id: doc.senderId.toString(),
      username: doc.senderSnapshot.username,
      avatarColor: doc.senderSnapshot.avatarColor,
    },
    content: doc.content,
    createdAt,
    cursor: `${createdAt}|${id}`,
  };
}

export async function getRoomMessages(
  roomId: string,
  opts?: { limit?: number; beforeCursor?: string; afterCursor?: string }
): Promise<MessagesPageResult> {
  await findRoomOrThrow(roomId);

  const limit = opts?.limit ?? 30;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', {
      limit: ['Limit must be an integer between 1 and 100'],
    });
  }

  const docs = await Message.find({ roomId: new Types.ObjectId(roomId) })
    .select(
      '_id roomId clientMessageId senderId senderSnapshot.username senderSnapshot.avatarColor content createdAt'
    )
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .lean();

  const hasMore = docs.length > limit;
  const pageDocs = hasMore ? docs.slice(0, limit) : docs;
  pageDocs.reverse();

  const messages = pageDocs.map((doc) => toMessageDTO(doc));
  const nextCursor = hasMore && messages.length > 0 ? messages[0].cursor : null;

  return {
    messages,
    hasMore,
    nextCursor,
  };
}
