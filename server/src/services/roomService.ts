import { Types } from 'mongoose';
import { z } from 'zod';
import { AppError } from '../lib/AppError';
import { sanitizeText } from '../lib/sanitize';
import { Room, type RoomDoc } from '../models/Room';
import type { RoomDTO } from '../types/contracts';

export const createRoomSchema = z.object({
  name: z.string({ required_error: 'Room name is required' }),
  description: z.string().optional(),
});

export type CreateRoomInput = z.infer<typeof createRoomSchema>;

type RoomLike = Pick<
  RoomDoc,
  'name' | 'slug' | 'description' | 'isDefault' | 'lastMessageAt' | 'createdAt'
> & {
  _id: Types.ObjectId;
};

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 11000;
}

export function slugifyRoomName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function toRoomDTO(doc: RoomLike, onlineCount = 0): RoomDTO {
  return {
    id: doc._id.toString(),
    name: doc.name,
    slug: doc.slug,
    description: doc.description ?? '',
    isDefault: doc.isDefault,
    onlineCount,
    lastMessageAt: doc.lastMessageAt ? new Date(doc.lastMessageAt).toISOString() : null,
    createdAt: new Date(doc.createdAt).toISOString(),
  };
}

export async function listRooms(onlineCounts?: Record<string, number>): Promise<RoomDTO[]> {
  const docs = await Room.find()
    .sort({ sortOrder: 1, lastMessageAt: -1, createdAt: 1 })
    .lean();

  return docs.map((doc) => toRoomDTO(doc, onlineCounts?.[doc._id.toString()] ?? 0));
}

export async function createRoom(
  input: { name: string; description?: string },
  userId: string
): Promise<RoomDTO> {
  const name = sanitizeText(input.name, { allowNewlines: false });
  const description =
    input.description !== undefined
      ? sanitizeText(input.description, { allowNewlines: false })
      : '';

  const details: Record<string, string[]> = {};
  if (name.length < 2 || name.length > 32) {
    details.name = ['Room name must be between 2 and 32 characters'];
  }
  if (description.length > 160) {
    details.description = ['Description must be at most 160 characters'];
  }

  const slug = slugifyRoomName(name);
  if (!details.name && !slug) {
    details.name = ['Room name must contain at least one letter or number'];
  }

  if (Object.keys(details).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', details);
  }

  try {
    const doc = await Room.create({
      name,
      slug,
      description,
      createdBy: new Types.ObjectId(userId),
      isDefault: false,
      sortOrder: 100,
      lastMessageAt: null,
    });
    return toRoomDTO(doc, 0);
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new AppError(409, 'CONFLICT', 'A room with this slug already exists', {
        name: [`A room with slug "${slug}" already exists`],
      });
    }
    throw err;
  }
}

export async function findRoomOrThrow(roomId: string): Promise<RoomDTO> {
  if (!Types.ObjectId.isValid(roomId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid roomId parameter');
  }

  const doc = await Room.findById(roomId).lean();
  if (!doc) {
    throw new AppError(404, 'NOT_FOUND', 'Room not found');
  }

  return toRoomDTO(doc, 0);
}
