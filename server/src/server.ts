import http from 'http';
import { attachSocketServer, createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/db';
import { env } from './config/env';
import { seedDatabase } from './services/seedService';
import { createSocketServer } from './sockets';

async function startServer(): Promise<void> {
  await connectDatabase(env.MONGODB_URI);
  await seedDatabase();

  const app = createApp();
  const server = http.createServer(app);
  const sock = createSocketServer(server);
  attachSocketServer(app, sock.io, sock.presenceStore);

  server.listen(env.PORT, () => {
    console.log(`PulseChat server listening on port ${env.PORT} (${env.NODE_ENV})`);
  });

  let shutdownPromise: Promise<void> | null = null;
  const shutdown = (signal: string): Promise<void> => {
    if (shutdownPromise) {
      return shutdownPromise;
    }

    shutdownPromise = (async () => {
      console.log(`Received ${signal}, shutting down gracefully...`);
      await sock.cleanup();
      if (server.listening) {
        await new Promise<void>((resolve, reject) => {
          server.close((err) => (err ? reject(err) : resolve()));
        });
      }
      await disconnectDatabase();
      process.exit(0);
    })();

    return shutdownPromise;
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

void startServer().catch((err: unknown) => {
  console.error('Failed to start PulseChat server:', err);
  process.exit(1);
});
