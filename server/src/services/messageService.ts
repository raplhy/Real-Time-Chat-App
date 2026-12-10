import { Types } from 'mongoose';
import { z } from 'zod';
import { AppError } from '../lib/AppError';
import { sanitizeText } from '../lib/sanitize';
import { Message, type MessageDoc } from '../models/Message';
import { Room } from '../models/Room';
import type { MessageDTO, PresenceUser } from '../types/contracts';
import { findRoomOrThrow } from './roomService';

const ISO_UTC_MS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const OBJECT_ID_HEX_RE = /^[a-fA-F0-9]{24}$/;
const INVALID_CURSOR_MSG = 'Invalid composite cursor format; expected ISO-8601|ObjectId';
const MESSAGE_PROJECTION =
  '_id roomId clientMessageId senderId senderSnapshot.username senderSnapshot.avatarColor content createdAt';

export function parseCompositeCursor(cursor: string): { createdAt: Date; id: Types.ObjectId } {
  const parts = cursor.split('|');
  if (parts.length !== 2) {
    throw new AppError(400, 'VALIDATION_ERROR', INVALID_CURSOR_MSG);
  }

  const [tsPart, idPart] = parts;
  if (!ISO_UTC_MS_RE.test(tsPart) || !OBJECT_ID_HEX_RE.test(idPart)) {
    throw new AppError(400, 'VALIDATION_ERROR', INVALID_CURSOR_MSG);
  }

  const ms = Date.parse(tsPart);
  if (Number.isNaN(ms)) {
    throw new AppError(400, 'VALIDATION_ERROR', INVALID_CURSOR_MSG);
  }

  const createdAt = new Date(ms);
  if (createdAt.toISOString() !== tsPart) {
    throw new AppError(400, 'VALIDATION_ERROR', INVALID_CURSOR_MSG);
  }

  return { createdAt, id: new Types.ObjectId(idPart) };
}

export const getRoomMessagesQuerySchema = z
  .object({
    limit: z
      .union([
        z
          .string()
          .regex(/^\d+$/, 'Limit must be an integer between 1 and 100')
          .transform((v) => Number(v)),
        z.number(),
      ])
      .refine((n) => Number.isInteger(n) && n >= 1 && n <= 100, {
        message: 'Limit must be an integer between 1 and 100',
      })
      .optional(),
    beforeCursor: z.string().min(1, INVALID_CURSOR_MSG).optional(),
    afterCursor: z.string().min(1, INVALID_CURSOR_MSG).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.beforeCursor !== undefined && val.afterCursor !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['beforeCursor'],
        message: 'beforeCursor and afterCursor are mutually exclusive',
      });
    }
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
  if (!OBJECT_ID_HEX_RE.test(roomId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid roomId parameter');
  }

  const limit = opts?.limit ?? 30;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', {
      limit: ['Limit must be an integer between 1 and 100'],
    });
  }

  if (opts?.beforeCursor !== undefined && opts?.afterCursor !== undefined) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'beforeCursor and afterCursor are mutually exclusive'
    );
  }

  const before = opts?.beforeCursor !== undefined ? parseCompositeCursor(opts.beforeCursor) : null;
  const after = opts?.afterCursor !== undefined ? parseCompositeCursor(opts.afterCursor) : null;

  await findRoomOrThrow(roomId);

  const roomObjectId = new Types.ObjectId(roomId);

  if (after) {
    const docs = await Message.find({
      roomId: roomObjectId,
      $or: [
        { createdAt: { $gt: after.createdAt } },
        { createdAt: after.createdAt, _id: { $gt: after.id } },
      ],
    })
      .select(MESSAGE_PROJECTION)
      .sort({ createdAt: 1, _id: 1 })
      .limit(limit + 1)
      .lean();

    const hasMore = docs.length > limit;
    const pageDocs = hasMore ? docs.slice(0, limit) : docs;
    const messages = pageDocs.map((doc) => toMessageDTO(doc));
    const nextCursor =
      hasMore && messages.length > 0 ? messages[messages.length - 1].cursor : null;

    return {
      messages,
      hasMore,
      nextCursor,
    };
  }

  const filter = before
    ? {
        roomId: roomObjectId,
        $or: [
          { createdAt: { $lt: before.createdAt } },
          { createdAt: before.createdAt, _id: { $lt: before.id } },
        ],
      }
    : { roomId: roomObjectId };

  const docs = await Message.find(filter)
    .select(MESSAGE_PROJECTION)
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
