import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { env } from '../config/env';
import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from '../types/contracts';
import { registerSocketHandlers } from './handlers';
import { PresenceStore } from './presenceStore';
import { socketAuthMiddleware } from './socketAuth';

export type TypedServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

export type TypedSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

export interface CreateSocketServerOptions {
  typingTtlMs?: number;
  enableRateLimit?: boolean;
}

export interface SocketServerBundle {
  io: TypedServer;
  presenceStore: PresenceStore;
  cleanup: () => Promise<void>;
}

export function createSocketServer(
  httpServer: HttpServer,
  _opts: CreateSocketServerOptions = {}
): SocketServerBundle {
  const io: TypedServer = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    InterServerEvents,
    SocketData
  >(httpServer, {
    cors: {
      origin: env.CLIENT_ORIGINS,
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    },
    maxHttpBufferSize: 16 * 1024,
    pingInterval: 25000,
    pingTimeout: 20000,
  });

  const presenceStore = new PresenceStore();

  io.use((socket, next) => {
    void socketAuthMiddleware(socket, next);
  });

  io.on('connection', (socket) => {
    registerSocketHandlers(io, socket, presenceStore);
  });

  let closePromise: Promise<void> | null = null;
  const cleanup = (): Promise<void> => {
    presenceStore.clear();
    if (!closePromise) {
      closePromise = new Promise<void>((resolve) => {
        io.close(() => resolve());
      });
    }
    return closePromise;
  };

  return { io, presenceStore, cleanup };
}
