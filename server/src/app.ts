import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { getHealth } from './controllers/healthController';

export interface CreateAppOptions {
  enableRateLimit?: boolean;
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

  app.get('/api/health', getHealth);

  return app;
}
