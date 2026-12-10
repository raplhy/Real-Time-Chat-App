import { AppError } from '../lib/AppError';
import * as messageService from '../services/messageService';
import * as roomService from '../services/roomService';
import type {
  MessageSendAck,
  RoomJoinAck,
  RoomLeaveAck,
  SocketAckError,
  SocketErrorCode,
} from '../types/contracts';
import type { TypedServer, TypedSocket } from './index';
import type { PresenceStore } from './presenceStore';

function parseRoomId(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) {
    return null;
  }
  const roomId = (payload as { roomId?: unknown }).roomId;
  if (typeof roomId !== 'string') {
    return null;
  }
  const trimmed = roomId.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseMessageSendPayload(
  payload: unknown
): { roomId: string; content: string; clientMessageId: string } | null {
  if (typeof payload !== 'object' || payload === null) {
    return null;
  }
  const { roomId, content, clientMessageId } = payload as {
    roomId?: unknown;
    content?: unknown;
    clientMessageId?: unknown;
  };
  if (
    typeof roomId !== 'string' ||
    typeof content !== 'string' ||
    typeof clientMessageId !== 'string'
  ) {
    return null;
  }
  const trimmedRoomId = roomId.trim();
  if (trimmedRoomId.length === 0) {
    return null;
  }
  return {
    roomId: trimmedRoomId,
    content,
    clientMessageId,
  };
}

function toSocketAckError(err: unknown): SocketAckError {
  if (err instanceof AppError) {
    let code: SocketErrorCode;
    if (err.code === 'CONFLICT') {
      code = 'VALIDATION_ERROR';
    } else if (
      err.code === 'VALIDATION_ERROR' ||
      err.code === 'NOT_FOUND' ||
      err.code === 'RATE_LIMITED'
    ) {
      code = err.code;
    } else {
      code = 'INTERNAL_ERROR';
    }
    return {
      ok: false,
      error: {
        code,
        message: err.message,
      },
    };
  }
  return {
    ok: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    },
  };
}

export function registerSocketHandlers(
  io: TypedServer,
  socket: TypedSocket,
  presenceStore: PresenceStore
): void {
  let roomOpChain: Promise<void> = Promise.resolve();

  const enqueueRoomOp = (op: () => Promise<void>): void => {
    roomOpChain = roomOpChain.then(op).catch(() => {
      // Operations handle their own errors and acks
    });
  };

  const broadcastPresenceIfChanged = (
    roomId: string,
    result: { changed: boolean; count: number; users: import('../types/contracts').PresenceUser[] }
  ): void => {
    if (!result.changed) return;
    io.to(roomId).emit('presence:room_users', {
      roomId,
      users: result.users,
      count: result.count,
    });
    io.emit('room:presence_count', {
      roomId,
      count: result.count,
    });
  };

  socket.on('room:join', (payload, ack) => {
    enqueueRoomOp(async () => {
      const respond = (res: RoomJoinAck): void => {
        if (typeof ack === 'function') {
          ack(res);
        }
      };

      const roomId = parseRoomId(payload);
      if (!roomId) {
        respond({
          ok: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'roomId must be a non-empty string',
          },
        });
        return;
      }

      try {
        const room = await roomService.findRoomOrThrow(roomId);
        if (socket.disconnected) {
          return;
        }

        const previousRoomId = socket.data.currentRoomId;
        if (previousRoomId && previousRoomId !== room.id) {
          await socket.leave(previousRoomId);
          const left = presenceStore.removeSocket(previousRoomId, socket.data.user.id, socket.id);
          broadcastPresenceIfChanged(previousRoomId, left);
        }

        if (socket.disconnected) {
          socket.data.currentRoomId = null;
          return;
        }

        if (socket.data.currentRoomId !== room.id) {
          await socket.join(room.id);
          if (socket.disconnected) {
            await socket.leave(room.id);
            socket.data.currentRoomId = null;
            return;
          }
          socket.data.currentRoomId = room.id;
        }

        const joined = presenceStore.addSocket(room.id, socket.data.user, socket.id);
        broadcastPresenceIfChanged(room.id, joined);

        respond({
          ok: true,
          roomId: room.id,
          onlineUsers: joined.users,
          typingUsers: [],
        });
      } catch (err) {
        respond(toSocketAckError(err));
      }
    });
  });

  socket.on('room:leave', (payload, ack) => {
    enqueueRoomOp(async () => {
      const respond = (res: RoomLeaveAck): void => {
        if (typeof ack === 'function') {
          ack(res);
        }
      };

      const roomId = parseRoomId(payload);
      if (!roomId) {
        respond({
          ok: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'roomId must be a non-empty string',
          },
        });
        return;
      }

      try {
        if (socket.data.currentRoomId === roomId || socket.rooms.has(roomId)) {
          await socket.leave(roomId);
        }
        if (socket.data.currentRoomId === roomId) {
          socket.data.currentRoomId = null;
        }

        const left = presenceStore.removeSocket(roomId, socket.data.user.id, socket.id);
        broadcastPresenceIfChanged(roomId, left);

        respond({ ok: true });
      } catch (err) {
        respond(toSocketAckError(err));
      }
    });
  });

  socket.on('message:send', async (payload, ack) => {
    const respond = (res: MessageSendAck): void => {
      if (typeof ack === 'function') {
        ack(res);
      }
    };

    try {
      await roomOpChain;

      const parsed = parseMessageSendPayload(payload);
      if (!parsed) {
        respond({
          ok: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid message payload',
          },
        });
        return;
      }

      if (socket.disconnected) {
        return;
      }

      if (socket.data.currentRoomId !== parsed.roomId) {
        respond({
          ok: false,
          error: {
            code: 'NOT_IN_ROOM',
            message: 'Join room before sending',
          },
        });
        return;
      }

      const { message, isDuplicate } = await messageService.createMessage({
        roomId: parsed.roomId,
        sender: socket.data.user,
        content: parsed.content,
        clientMessageId: parsed.clientMessageId,
      });

      if (!isDuplicate) {
        io.to(parsed.roomId).emit('message:new', { message });
      }

      respond(isDuplicate ? { ok: true, message, isDuplicate: true } : { ok: true, message });
    } catch (err) {
      respond(toSocketAckError(err));
    }
  });

  socket.on('disconnect', () => {
    enqueueRoomOp(async () => {
      socket.data.currentRoomId = null;
      const removals = presenceStore.removeSocketFromAll(socket.data.user.id, socket.id);
      for (const removal of removals) {
        broadcastPresenceIfChanged(removal.roomId, removal);
      }
    });
  });
}
