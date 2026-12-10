import cors from 'cors';
import express, { type Application, type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { AppError } from './lib/AppError';
import { errorHandler } from './middleware/errorHandler';
import { apiRouter } from './routes';
import type { TypedServer } from './sockets';
import type { PresenceStore } from './sockets/presenceStore';

export interface CreateAppOptions {
  enableRateLimit?: boolean;
}

export function attachSocketServer(
  app: Application,
  io: TypedServer,
  presenceStore?: PresenceStore
): void {
  app.set('io', io);
  if (presenceStore) {
    app.set('presenceStore', presenceStore);
  }
}

export function getSocketServer(app: Application): TypedServer | undefined {
  const io: unknown = app.get('io');
  return io ? (io as TypedServer) : undefined;
}

export function getPresenceStore(app: Application): PresenceStore | undefined {
  const store: unknown = app.get('presenceStore');
  return store ? (store as PresenceStore) : undefined;
}

export function createApp(_opts: CreateAppOptions = {}): Express {
  const app = express();

  if (env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
        },
      },
    })
  );

  app.use(
    cors({
      origin: env.CLIENT_ORIGINS,
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use(express.json({ limit: '16kb' }));

  app.use('/api', apiRouter);

  app.use('/api', (_req, _res, next) => {
    next(new AppError(404, 'NOT_FOUND', 'Route not found'));
  });

  app.use(errorHandler);

  return app;
}
