import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  MessageSendAck,
  RoomJoinAck,
  ServerToClientEvents,
} from '../types/contracts';
import { useChatStore } from '../stores/useChatStore';
import { useSocketStore } from '../stores/useSocketStore';

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const SOCKET_URL =
  (import.meta.env.VITE_SOCKET_URL as string | undefined)?.trim() || 'http://localhost:5000';

const ACK_TIMEOUT_MS = 10_000;

let socket: TypedSocket | null = null;
let currentToken: string | null = null;
const pendingAckTimers = new Set<ReturnType<typeof setTimeout>>();

function clearPendingTimers(): void {
  for (const timer of pendingAckTimers) {
    clearTimeout(timer);
  }
  pendingAckTimers.clear();
}

function cleanupSocket(): void {
  clearPendingTimers();
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
  currentToken = null;
}

export const socketService = {
  connect(token: string): void {
    if (socket && currentToken === token) {
      return;
    }

    cleanupSocket();
    currentToken = token;
    useSocketStore.getState().setStatus('connecting', null);

    const nextSocket: TypedSocket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      reconnectionAttempts: Infinity,
    });

    socket = nextSocket;

    nextSocket.on('connect', () => {
      useSocketStore.getState().setStatus('connected');
      const activeRoomId = useChatStore.getState().activeRoomId;
      if (activeRoomId) {
        socketService.joinRoom(activeRoomId);
      }
    });

    nextSocket.on('disconnect', (reason) => {
      useSocketStore
        .getState()
        .setStatus(reason === 'io client disconnect' ? 'disconnected' : 'reconnecting', reason);
    });

    nextSocket.on('connect_error', (err) => {
      useSocketStore.getState().setStatus('reconnecting', err.message);
    });

    nextSocket.on('message:new', ({ message }) => {
      useChatStore.getState().receiveMessage(message);
    });

    nextSocket.on('room:created', ({ room }) => {
      useChatStore.getState().appendRoom(room);
    });

    nextSocket.on('presence:room_users', ({ roomId, users, count }) => {
      useChatStore.getState().setRoomPresence(roomId, users, count);
    });

    nextSocket.on('room:presence_count', ({ roomId, count }) => {
      useChatStore.getState().setRoomOnlineCount(roomId, count);
    });
  },

  disconnect(): void {
    cleanupSocket();
    useSocketStore.getState().setStatus('disconnected', null);
  },

  isConnected(): boolean {
    return Boolean(socket?.connected);
  },

  joinRoom(roomId: string, onAck?: (res: RoomJoinAck) => void): void {
    if (!socket?.connected) return;
    socket.emit('room:join', { roomId }, (res) => {
      if (res.ok && useChatStore.getState().activeRoomId === res.roomId) {
        useChatStore.getState().setRoomPresence(res.roomId, res.onlineUsers, res.onlineUsers.length);
      }
      onAck?.(res);
    });
  },

  leaveRoom(roomId: string): void {
    if (!socket?.connected) return;
    socket.emit('room:leave', { roomId });
  },

  sendMessage(
    payload: { roomId: string; content: string; clientMessageId: string },
    onAck: (res: MessageSendAck) => void
  ): void {
    if (!socket?.connected) {
      onAck({
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Offline — click Retry once reconnected',
        },
      });
      return;
    }

    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      pendingAckTimers.delete(timer);
      onAck({
        ok: false,
        error: {
          code: 'TIMEOUT',
          message: 'Message timed out — click Retry',
        },
      });
    }, ACK_TIMEOUT_MS);

    pendingAckTimers.add(timer);

    socket.emit('message:send', payload, (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      pendingAckTimers.delete(timer);
      onAck(res);
    });
  },

  emitTypingStart(roomId: string): void {
    if (!socket?.connected) return;
    socket.emit('typing:start', { roomId });
  },

  emitTypingStop(roomId: string): void {
    if (!socket?.connected) return;
    socket.emit('typing:stop', { roomId });
  },
};
