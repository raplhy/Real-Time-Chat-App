import { Types } from 'mongoose';
import { z } from 'zod';
import { AppError } from '../lib/AppError';
import { sanitizeText } from '../lib/sanitize';
import { Message, type MessageDoc } from '../models/Message';
import { Room } from '../models/Room';
import type { MessageDTO, PresenceUser } from '../types/contracts';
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

export interface CreateMessageInput {
  roomId: string;
  sender: PresenceUser;
  content: string;
  clientMessageId: string;
}

export interface CreateMessageResult {
  message: MessageDTO;
  isDuplicate: boolean;
}

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 11000;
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

export async function createMessage(input: CreateMessageInput): Promise<CreateMessageResult> {
  if (!Types.ObjectId.isValid(input.roomId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid room ID', {
      roomId: ['Invalid room ID'],
    });
  }
  if (!Types.ObjectId.isValid(input.sender.id)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid sender ID', {
      senderId: ['Invalid sender ID'],
    });
  }

  const content = sanitizeText(input.content, { allowNewlines: true });
  const clientMessageId = input.clientMessageId.trim();

  const details: Record<string, string[]> = {};
  if (content.length < 1 || content.length > 2000) {
    details.content = ['Message content must be between 1 and 2000 characters'];
  }
  if (clientMessageId.length < 1 || clientMessageId.length > 64) {
    details.clientMessageId = ['clientMessageId must be between 1 and 64 characters'];
  }
  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', details);
  }

  const roomObjectId = new Types.ObjectId(input.roomId);
  const senderObjectId = new Types.ObjectId(input.sender.id);

  try {
    const doc = await Message.create({
      roomId: roomObjectId,
      senderId: senderObjectId,
      senderSnapshot: {
        username: input.sender.username,
        avatarColor: input.sender.avatarColor,
      },
      content,
      clientMessageId,
    });

    await Room.updateOne({ _id: doc.roomId }, { $max: { lastMessageAt: doc.createdAt } });

    return {
      message: toMessageDTO(doc),
      isDuplicate: false,
    };
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      const existing = await Message.findOne({ roomId: roomObjectId, clientMessageId })
        .select(
          '_id roomId clientMessageId senderId senderSnapshot.username senderSnapshot.avatarColor content createdAt'
        )
        .lean();

      if (!existing) {
        throw err;
      }
      if (existing.senderId.toString() !== input.sender.id) {
        throw new AppError(409, 'CONFLICT', 'clientMessageId already belongs to another user');
      }

      return {
        message: toMessageDTO(existing),
        isDuplicate: true,
      };
    }

    throw err;
  }
}
