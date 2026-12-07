import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { loadEnvFile } from '../src/config/env';
import { Message } from '../src/models/Message';
import { Room } from '../src/models/Room';
import { User } from '../src/models/User';
import { seedDatabase } from '../src/services/seedService';
import { assertSafeTestDbUri } from './setup';

describe('Task 1: Safety guard, health check & idempotent seed', () => {
  it('rejects non-test production Mongo URIs', () => {
    expect(() => assertSafeTestDbUri('mongodb+srv://u:p@cluster.mongodb.net/pulsechat')).toThrow();
    expect(() => assertSafeTestDbUri('mongodb://127.0.0.1:27017/pulsechat_test')).not.toThrow();
  });

  it('GET /api/health returns 200 with connected db', async () => {
    const res = await request(createApp()).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'connected' });
    expect(typeof res.body.uptimeSec).toBe('number');
  });

  it('seedDatabase is idempotent and enforces unique (roomId, clientMessageId)', async () => {
    await seedDatabase();
    await seedDatabase();
    expect(await User.countDocuments({ isDemo: true })).toBe(2);
    const rooms = await Room.find().sort({ sortOrder: 1 }).lean();
    expect(rooms.map((r) => [r.slug, r.sortOrder])).toEqual([
      ['general', 1],
      ['random', 2],
      ['engineering', 3],
    ]);
    expect(await Message.countDocuments()).toBe(3);
    const sample = await Message.findOne().lean();
    await expect(
      Message.create({
        roomId: sample!.roomId,
        senderId: sample!.senderId,
        senderSnapshot: sample!.senderSnapshot,
        content: 'dup',
        clientMessageId: sample!.clientMessageId,
      })
    ).rejects.toMatchObject({ code: 11000 });
  });
});

describe('Native server/.env loader', () => {
  const tempDirs: string[] = [];

  function makeTempEnvFile(contents: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pulsechat-env-'));
    tempDirs.push(dir);
    const envPath = path.join(dir, '.env');
    fs.writeFileSync(envPath, contents, 'utf8');
    return envPath;
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('never loads a local .env file when NODE_ENV is test or VITEST is set', () => {
    const envPath = makeTempEnvFile('MONGODB_URI=mongodb://127.0.0.1:27017/from_file\n');

    const testEnv: NodeJS.ProcessEnv = { NODE_ENV: 'test' };
    expect(loadEnvFile(testEnv, envPath)).toBe(false);
    expect(testEnv.MONGODB_URI).toBeUndefined();

    const vitestEnv: NodeJS.ProcessEnv = { NODE_ENV: 'development', VITEST: 'true' };
    expect(loadEnvFile(vitestEnv, envPath)).toBe(false);
    expect(vitestEnv.MONGODB_URI).toBeUndefined();
  });

  it('never overwrites keys already defined in the target env object', () => {
    const envPath = makeTempEnvFile(
      'PORT=6000\nJWT_SECRET=from-file-secret-at-least-32-chars-long\n'
    );
    const target: NodeJS.ProcessEnv = { NODE_ENV: 'development', PORT: '5050' };

    expect(loadEnvFile(target, envPath)).toBe(true);
    expect(target.PORT).toBe('5050');
    expect(target.JWT_SECRET).toBe('from-file-secret-at-least-32-chars-long');
  });

  it('parses CRLF and LF lines, blank lines, leading # comments, matching outer quotes, and # inside values', () => {
    const envPath = makeTempEnvFile(
      [
        '# Leading comment',
        '',
        '   # Indented comment',
        'DOUBLE_QUOTED="hello # world"\r',
        "SINGLE_QUOTED='value#with#hashes'",
        'UNQUOTED=plain#text\r',
        'UNMATCHED_QUOTE="keep-me',
        'EMPTY_QUOTED=""\r',
      ].join('\n')
    );
    const target: NodeJS.ProcessEnv = { NODE_ENV: 'development' };

    expect(loadEnvFile(target, envPath)).toBe(true);
    expect(target.DOUBLE_QUOTED).toBe('hello # world');
    expect(target.SINGLE_QUOTED).toBe('value#with#hashes');
    expect(target.UNQUOTED).toBe('plain#text');
    expect(target.UNMATCHED_QUOTE).toBe('"keep-me');
    expect(target.EMPTY_QUOTED).toBe('');
  });

  it('preserves values containing multiple equals signs such as MongoDB connection strings', () => {
    const uri =
      'mongodb+srv://user:pass=123@cluster0.example.mongodb.net/pulsechat?retryWrites=true&w=majority&appName=PulseChat';
    const envPath = makeTempEnvFile(`MONGODB_URI=${uri}\r\n`);
    const target: NodeJS.ProcessEnv = { NODE_ENV: 'development' };

    expect(loadEnvFile(target, envPath)).toBe(true);
    expect(target.MONGODB_URI).toBe(uri);
  });
});
