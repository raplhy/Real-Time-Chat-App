process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-key-at-least-32-characters-long';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/pulsechat_test';

import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { connectDatabase, disconnectDatabase } from '../src/config/db';
import { Message } from '../src/models/Message';
import { Room } from '../src/models/Room';
import { User } from '../src/models/User';

let mongoServer: MongoMemoryServer | null = null;

export function assertSafeTestDbUri(uri: string): void {
  if (!uri.startsWith('mongodb://') || uri.startsWith('mongodb+srv://')) {
    throw new Error(`Unsafe test DB URI rejected: ${uri}`);
  }

  const withoutQuery = uri.split('?')[0];
  const lastSlash = withoutQuery.lastIndexOf('/');
  const dbName = lastSlash >= 0 ? withoutQuery.slice(lastSlash + 1) : '';

  if (!dbName.endsWith('_test') && !dbName.endsWith('-test')) {
    throw new Error(`Test DB name must end with "_test" or "-test", got "${dbName}"`);
  }
}

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri('pulsechat_test');
  assertSafeTestDbUri(uri);
  await connectDatabase(uri);
  await Promise.all([User.syncIndexes(), Room.syncIndexes(), Message.syncIndexes()]);
});

beforeEach(async () => {
  const collections = mongoose.connection.collections;
  await Promise.all(Object.values(collections).map((col) => col.deleteMany({})));
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
    mongoServer = null;
  }
});
