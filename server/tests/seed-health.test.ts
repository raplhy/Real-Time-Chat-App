import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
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
