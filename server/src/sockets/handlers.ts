import { AppError } from '../lib/AppError';
import * as roomService from '../services/roomService';
import type {
  RoomJoinAck,
  RoomLeaveAck,
  SocketAckError,
  SocketErrorCode,
} from '../types/contracts';
import type { TypedServer, TypedSocket } from './index';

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

function toSocketAckError(err: unknown): SocketAckError {
  if (err instanceof AppError) {
    const code: SocketErrorCode =
      err.code === 'VALIDATION_ERROR' ||
      err.code === 'NOT_FOUND' ||
      err.code === 'RATE_LIMITED'
        ? err.code
        : 'INTERNAL_ERROR';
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

export function registerSocketHandlers(_io: TypedServer, socket: TypedSocket): void {
  let roomOpChain: Promise<void> = Promise.resolve();

  const enqueueRoomOp = (op: () => Promise<void>): void => {
    roomOpChain = roomOpChain.then(op).catch(() => {
      // Operations handle their own errors and acks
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
        }

        if (socket.data.currentRoomId !== room.id) {
          await socket.join(room.id);
          socket.data.currentRoomId = room.id;
        }

        respond({
          ok: true,
          roomId: room.id,
          onlineUsers: [],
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

        respond({ ok: true });
      } catch (err) {
        respond(toSocketAckError(err));
      }
    });
  });

  socket.on('disconnect', () => {
    socket.data.currentRoomId = null;
  });
}
