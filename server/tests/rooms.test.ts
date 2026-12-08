import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { Message } from '../src/models/Message';
import { Room } from '../src/models/Room';
import { User } from '../src/models/User';
import { seedDatabase } from '../src/services/seedService';

const app = createApp();

describe('Task 4: Rooms REST API & baseline message history', () => {
  let token: string;

  beforeEach(async () => {
    await seedDatabase();
    const res = await request(app).post('/api/auth/demo').send({ account: 'alex' });
    token = res.body.token as string;
  });

  describe('Authentication guard', () => {
    it('rejects unauthenticated requests to GET/POST /api/rooms and GET /api/rooms/:roomId/messages with 401 AUTH_REQUIRED', async () => {
      const listRes = await request(app).get('/api/rooms');
      expect(listRes.status).toBe(401);
      expect(listRes.body.error.code).toBe('AUTH_REQUIRED');

      const createRes = await request(app).post('/api/rooms').send({ name: 'Design' });
      expect(createRes.status).toBe(401);
      expect(createRes.body.error.code).toBe('AUTH_REQUIRED');

      const msgsRes = await request(app).get('/api/rooms/000000000000000000000000/messages');
      expect(msgsRes.status).toBe(401);
      expect(msgsRes.body.error.code).toBe('AUTH_REQUIRED');
    });
  });

  describe('GET /api/rooms', () => {
    it('keeps #general, #random, #engineering pinned at top regardless of newer lastMessageAt on #engineering', async () => {
      await Room.updateOne(
        { slug: 'engineering' },
        { $set: { lastMessageAt: new Date(Date.now() + 60_000) } }
      );

      const res = await request(app)
        .get('/api/rooms')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.rooms.slice(0, 3).map((r: { slug: string }) => r.slug)).toEqual([
        'general',
        'random',
        'engineering',
      ]);
    });

    it('returns canonical RoomDTO objects with zero private MongoDB fields', async () => {
      const res = await request(app)
        .get('/api/rooms')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.rooms).toHaveLength(3);

      const expectedKeys = [
        'createdAt',
        'description',
        'id',
        'isDefault',
        'lastMessageAt',
        'name',
        'onlineCount',
        'slug',
      ].sort();

      for (const room of res.body.rooms as Record<string, unknown>[]) {
        expect(Object.keys(room).sort()).toEqual(expectedKeys);
        expect(room.onlineCount).toBe(0);
        expect(room._id).toBeUndefined();
        expect(room.sortOrder).toBeUndefined();
        expect(room.createdBy).toBeUndefined();
        expect(room.__v).toBeUndefined();
        expect(room.updatedAt).toBeUndefined();
      }
    });
  });

  describe('POST /api/rooms', () => {
    it('creates a public room with normalized slug, sanitized plain-text description, and isDefault: false', async () => {
      const res = await request(app)
        .post('/api/rooms')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: '  Design\tCritique\u0007  ',
          description: 'UI feedback\nwith <b>Hi</b>\u0000 tags',
        });

      expect(res.status).toBe(201);
      expect(Object.keys(res.body.room).sort()).toEqual(
        [
          'createdAt',
          'description',
          'id',
          'isDefault',
          'lastMessageAt',
          'name',
          'onlineCount',
          'slug',
        ].sort()
      );
      expect(res.body.room).toMatchObject({
        name: 'Design\tCritique',
        slug: 'design-critique',
        description: 'UI feedback with <b>Hi</b> tags',
        isDefault: false,
        onlineCount: 0,
        lastMessageAt: null,
      });
    });

    it('sets omitted or blank description to empty string', async () => {
      const omitted = await request(app)
        .post('/api/rooms')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Backend Guild' });
      expect(omitted.status).toBe(201);
      expect(omitted.body.room.description).toBe('');

      const blank = await request(app)
        .post('/api/rooms')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Frontend Guild', description: '   \u0000\n\t  ' });
      expect(blank.status).toBe(201);
      expect(blank.body.room.description).toBe('');
    });

    it('rejects duplicate derived slugs with 409 CONFLICT', async () => {
      const first = await request(app)
        .post('/api/rooms')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Design Critique' });
      expect(first.status).toBe(201);

      const dup = await request(app)
        .post('/api/rooms')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'design---critique' });
      expect(dup.status).toBe(409);
      expect(dup.body.error.code).toBe('CONFLICT');
    });

    it('rejects empty derived slugs with 400 VALIDATION_ERROR', async () => {
      for (const badName of ['!!!', '---', '@#$%']) {
        const res = await request(app)
          .post('/api/rooms')
          .set('Authorization', `Bearer ${token}`)
          .send({ name: badName });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      }
    });

    it('rejects control-character or whitespace-only names with 400 VALIDATION_ERROR [Review Focus #1]', async () => {
      const res = await request(app)
        .post('/api/rooms')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: '\u0000\u0007   \t\n' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects names shorter than 2 or longer than 32 chars and descriptions longer than 160 chars after sanitization', async () => {
      const tooShort = await request(app)
        .post('/api/rooms')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'a\u0000\u0007' });
      expect(tooShort.status).toBe(400);
      expect(tooShort.body.error.code).toBe('VALIDATION_ERROR');

      const tooLongName = await request(app)
        .post('/api/rooms')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'a'.repeat(33) });
      expect(tooLongName.status).toBe(400);
      expect(tooLongName.body.error.code).toBe('VALIDATION_ERROR');

      const tooLongDesc = await request(app)
        .post('/api/rooms')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Valid Room', description: 'x'.repeat(161) });
      expect(tooLongDesc.status).toBe(400);
      expect(tooLongDesc.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /api/rooms/:roomId/messages', () => {
    it('returns seeded messages ascending with canonical MessageDTO shape', async () => {
      const roomsRes = await request(app)
        .get('/api/rooms')
        .set('Authorization', `Bearer ${token}`);
      const generalId = roomsRes.body.rooms[0].id as string;

      const res = await request(app)
        .get(`/api/rooms/${generalId}/messages`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.messages).toHaveLength(1);
      expect(res.body.hasMore).toBe(false);
      expect(res.body.nextCursor).toBeNull();

      const msg = res.body.messages[0] as Record<string, unknown>;
      expect(Object.keys(msg).sort()).toEqual(
        ['clientMessageId', 'content', 'createdAt', 'cursor', 'id', 'roomId', 'sender'].sort()
      );
      expect(msg._id).toBeUndefined();
      expect(msg.senderId).toBeUndefined();
      expect(msg.senderSnapshot).toBeUndefined();
      expect(msg.roomId).toBe(generalId);
      expect(msg.cursor).toBe(`${msg.createdAt as string}|${msg.id as string}`);

      const sender = msg.sender as Record<string, unknown>;
      expect(Object.keys(sender).sort()).toEqual(['avatarColor', 'id', 'username']);
      expect(sender.email).toBeUndefined();
      expect(sender.passwordHash).toBeUndefined();
    });

    it('returns newest limit messages ascending with hasMore and nextCursor === messages[0].cursor', async () => {
      const createdRoom = await request(app)
        .post('/api/rooms')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'History Room' });
      const roomId = createdRoom.body.room.id as string;

      const alex = await User.findOne({ usernameLower: 'alex' }).lean();
      expect(alex).not.toBeNull();

      const baseTime = Date.now() - 10_000;
      await Message.insertMany(
        [1, 2, 3, 4, 5].map((i) => ({
          roomId,
          senderId: alex!._id,
          senderSnapshot: { username: alex!.username, avatarColor: alex!.avatarColor },
          content: `Message ${i}`,
          clientMessageId: `hist-${i}`,
          createdAt: new Date(baseTime + i * 1000),
        }))
      );

      const pageRes = await request(app)
        .get(`/api/rooms/${roomId}/messages?limit=3`)
        .set('Authorization', `Bearer ${token}`);

      expect(pageRes.status).toBe(200);
      expect(pageRes.body.messages.map((m: { content: string }) => m.content)).toEqual([
        'Message 3',
        'Message 4',
        'Message 5',
      ]);
      expect(pageRes.body.hasMore).toBe(true);
      expect(pageRes.body.nextCursor).toBe(pageRes.body.messages[0].cursor);

      const fullRes = await request(app)
        .get(`/api/rooms/${roomId}/messages?limit=5`)
        .set('Authorization', `Bearer ${token}`);

      expect(fullRes.status).toBe(200);
      expect(fullRes.body.messages).toHaveLength(5);
      expect(fullRes.body.hasMore).toBe(false);
      expect(fullRes.body.nextCursor).toBeNull();
    });

    it('returns empty page for a room with no messages', async () => {
      const createdRoom = await request(app)
        .post('/api/rooms')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Empty Room' });
      const roomId = createdRoom.body.room.id as string;

      const res = await request(app)
        .get(`/api/rooms/${roomId}/messages`)
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        messages: [],
        hasMore: false,
        nextCursor: null,
      });
    });

    it('rejects invalid limit query values with 400 VALIDATION_ERROR', async () => {
      const roomsRes = await request(app)
        .get('/api/rooms')
        .set('Authorization', `Bearer ${token}`);
      const generalId = roomsRes.body.rooms[0].id as string;

      for (const badLimit of ['0', '-1', '101', 'abc', '1.5']) {
        const res = await request(app)
          .get(`/api/rooms/${generalId}/messages?limit=${badLimit}`)
          .set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      }
    });

    it('returns 404 NOT_FOUND for a valid nonexistent ObjectId', async () => {
      const res = await request(app)
        .get('/api/rooms/000000000000000000000000/messages')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('rejects malformed roomId values with 400 VALIDATION_ERROR [Review Focus #2]', async () => {
      const res = await request(app)
        .get('/api/rooms/not-an-object-id/messages')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });
});
