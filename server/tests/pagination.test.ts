import { Types } from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { AppError } from '../src/lib/AppError';
import { Message } from '../src/models/Message';
import { User } from '../src/models/User';
import { parseCompositeCursor } from '../src/services/messageService';
import { seedDatabase } from '../src/services/seedService';
import type { MessageDTO } from '../src/types/contracts';

const app = createApp();

const TIE_TIMESTAMP = new Date('2026-12-10T10:00:05.000Z');

function makeOrderedObjectId(index: number): Types.ObjectId {
  return new Types.ObjectId(String(index).padStart(24, '0'));
}

describe('Task 9: Composite-cursor pagination, same-millisecond tie-breaking & validation', () => {
  let token: string;
  let alexId: Types.ObjectId;
  let alexUsername: string;
  let alexAvatarColor: string;
  let roomId: string;

  beforeEach(async () => {
    await seedDatabase();
    const res = await request(app).post('/api/auth/demo').send({ account: 'alex' });
    token = res.body.token as string;

    const alex = await User.findOne({ usernameLower: 'alex' }).lean();
    expect(alex).not.toBeNull();
    alexId = alex!._id;
    alexUsername = alex!.username;
    alexAvatarColor = alex!.avatarColor;

    const createdRoom = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Pagination Lab' });
    expect(createdRoom.status).toBe(201);
    roomId = createdRoom.body.room.id as string;
  });

  async function seed35MessagesWithSameMsBoundary(): Promise<MessageDTO[]> {
    const roomObjectId = new Types.ObjectId(roomId);
    const docs = Array.from({ length: 35 }, (_, idx) => {
      const n = idx + 1;
      let createdAt: Date;
      if (n <= 3) {
        // M1..M3: 10:00:01 .. 10:00:03
        createdAt = new Date(Date.parse('2026-12-10T10:00:00.000Z') + n * 1000);
      } else if (n >= 4 && n <= 7) {
        // M4..M7 share exact same millisecond straddling limit=30 boundary (M5 | M6)
        createdAt = TIE_TIMESTAMP;
      } else {
        // M8..M35: 10:00:06 .. 10:00:33
        createdAt = new Date(Date.parse('2026-12-10T10:00:05.000Z') + (n - 7) * 1000);
      }

      return {
        _id: makeOrderedObjectId(n),
        roomId: roomObjectId,
        senderId: alexId,
        senderSnapshot: { username: alexUsername, avatarColor: alexAvatarColor },
        content: `M${n}`,
        clientMessageId: `msg-${n}`,
        createdAt,
      };
    });

    await Message.insertMany(docs);

    return docs.map((d) => {
      const id = d._id.toString();
      const createdAt = d.createdAt.toISOString();
      return {
        id,
        roomId,
        clientMessageId: d.clientMessageId,
        sender: { id: alexId.toString(), username: alexUsername, avatarColor: alexAvatarColor },
        content: d.content,
        createdAt,
        cursor: `${createdAt}|${id}`,
      };
    });
  }

  describe('parseCompositeCursor unit validation', () => {
    it('parses a valid ISO-8601 UTC millisecond + 24-hex ObjectId cursor', () => {
      const oid = '675303c19b4c5d6e7f890301';
      const ts = '2026-12-10T10:00:05.000Z';
      const parsed = parseCompositeCursor(`${ts}|${oid}`);

      expect(parsed.createdAt).toBeInstanceOf(Date);
      expect(parsed.createdAt.toISOString()).toBe(ts);
      expect(parsed.id).toBeInstanceOf(Types.ObjectId);
      expect(parsed.id.toString()).toBe(oid);
    });

    it('rejects malformed cursors with 400 VALIDATION_ERROR AppError', () => {
      const invalidCursors = [
        '',
        'garbage',
        '2026-12-10T10:00:05.000Z',
        '|675303c19b4c5d6e7f890301',
        '2026-12-10T10:00:05.000Z|',
        '2026-12-10T10:00:05.000Z|675303c19b4c5d6e7f890301|extra',
        'not-a-date|675303c19b4c5d6e7f890301',
        '1702202400000|675303c19b4c5d6e7f890301',
        'Dec 10 2026|675303c19b4c5d6e7f890301',
        '2026-13-01T10:00:05.000Z|675303c19b4c5d6e7f890301',
        '2026-02-30T10:00:05.000Z|675303c19b4c5d6e7f890301',
        '2026-12-10T10:00:05Z|675303c19b4c5d6e7f890301',
        '2026-12-10T10:00:05.000Z|123456789012',
        '2026-12-10T10:00:05.000Z|abcdefghijkl',
        '2026-12-10T10:00:05.000Z|675303c19b4c5d6e7f89030',
        '2026-12-10T10:00:05.000Z|zzzzzzzzzzzzzzzzzzzzzzzz',
      ];

      for (const bad of invalidCursors) {
        let caught: unknown;
        try {
          parseCompositeCursor(bad);
        } catch (err) {
          caught = err;
        }
        expect(caught, `expected cursor "${bad}" to throw`).toBeInstanceOf(AppError);
        const appErr = caught as AppError;
        expect(appErr.statusCode).toBe(400);
        expect(appErr.code).toBe('VALIDATION_ERROR');
      }
    });
  });

  describe('Same-millisecond tie-breaking across pagination boundaries [Review Focus #4]', () => {
    it('pages 35 messages backward (beforeCursor) and forward (afterCursor) across identical-ms boundary with zero skips or duplicates', async () => {
      const expected = await seed35MessagesWithSameMsBoundary();

      // Page 1: initial load limit=30 -> M6..M35 ascending
      const p1 = await request(app)
        .get(`/api/rooms/${roomId}/messages?limit=30`)
        .set('Authorization', `Bearer ${token}`);

      expect(p1.status).toBe(200);
      expect(p1.body.messages).toHaveLength(30);
      expect(p1.body.messages.map((m: MessageDTO) => m.content)).toEqual(
        expected.slice(5).map((m) => m.content)
      );
      expect(p1.body.hasMore).toBe(true);
      expect(p1.body.nextCursor).toBe(p1.body.messages[0].cursor);
      expect(p1.body.nextCursor).toBe(expected[5].cursor);

      // Page 2: backward beforeCursor=M6.cursor -> M1..M5 ascending
      const p2 = await request(app)
        .get(
          `/api/rooms/${roomId}/messages?limit=30&beforeCursor=${encodeURIComponent(
            p1.body.nextCursor as string
          )}`
        )
        .set('Authorization', `Bearer ${token}`);

      expect(p2.status).toBe(200);
      expect(p2.body.messages).toHaveLength(5);
      expect(p2.body.messages.map((m: MessageDTO) => m.content)).toEqual(
        expected.slice(0, 5).map((m) => m.content)
      );
      expect(p2.body.hasMore).toBe(false);
      expect(p2.body.nextCursor).toBeNull();

      // Combined backward pages: exact 35 unique messages M1..M35 ascending
      const combinedBackward = [...(p2.body.messages as MessageDTO[]), ...(p1.body.messages as MessageDTO[])];
      expect(combinedBackward).toHaveLength(35);
      expect(new Set(combinedBackward.map((m) => m.id)).size).toBe(35);
      expect(combinedBackward.map((m) => m.id)).toEqual(expected.map((m) => m.id));

      // Forward backfill page 1 across same-ms boundary: afterCursor=M1.cursor, limit=4 -> M2..M5
      const after1 = await request(app)
        .get(
          `/api/rooms/${roomId}/messages?limit=4&afterCursor=${encodeURIComponent(
            expected[0].cursor
          )}`
        )
        .set('Authorization', `Bearer ${token}`);

      expect(after1.status).toBe(200);
      expect(after1.body.messages).toHaveLength(4);
      expect(after1.body.messages.map((m: MessageDTO) => m.content)).toEqual(['M2', 'M3', 'M4', 'M5']);
      expect(after1.body.hasMore).toBe(true);
      expect(after1.body.nextCursor).toBe(expected[4].cursor);
      expect(after1.body.nextCursor).toBe(after1.body.messages[3].cursor);

      // Forward backfill page 2 across same-ms boundary: afterCursor=M5.cursor, limit=30 -> M6..M35
      const after2 = await request(app)
        .get(
          `/api/rooms/${roomId}/messages?limit=30&afterCursor=${encodeURIComponent(
            after1.body.nextCursor as string
          )}`
        )
        .set('Authorization', `Bearer ${token}`);

      expect(after2.status).toBe(200);
      expect(after2.body.messages).toHaveLength(30);
      expect(after2.body.messages.map((m: MessageDTO) => m.content)).toEqual(
        expected.slice(5).map((m) => m.content)
      );
      expect(after2.body.hasMore).toBe(false);
      expect(after2.body.nextCursor).toBeNull();

      // Combined forward pages: exact [M1, ...after1, ...after2] === [M1..M35]
      const combinedForward = [
        expected[0],
        ...(after1.body.messages as MessageDTO[]),
        ...(after2.body.messages as MessageDTO[]),
      ];
      expect(combinedForward).toHaveLength(35);
      expect(new Set(combinedForward.map((m) => m.id)).size).toBe(35);
      expect(combinedForward.map((m) => m.id)).toEqual(expected.map((m) => m.id));
    });
  });

  describe('Exact nextCursor & empty-result contract', () => {
    it('returns hasMore: false and nextCursor: null when total <= limit and for out-of-bounds cursors', async () => {
      const expected = await seed35MessagesWithSameMsBoundary();

      const allRes = await request(app)
        .get(`/api/rooms/${roomId}/messages?limit=35`)
        .set('Authorization', `Bearer ${token}`);
      expect(allRes.status).toBe(200);
      expect(allRes.body.messages).toHaveLength(35);
      expect(allRes.body.hasMore).toBe(false);
      expect(allRes.body.nextCursor).toBeNull();

      const beforeOldest = await request(app)
        .get(
          `/api/rooms/${roomId}/messages?limit=30&beforeCursor=${encodeURIComponent(
            expected[0].cursor
          )}`
        )
        .set('Authorization', `Bearer ${token}`);
      expect(beforeOldest.status).toBe(200);
      expect(beforeOldest.body).toEqual({ messages: [], hasMore: false, nextCursor: null });

      const afterNewest = await request(app)
        .get(
          `/api/rooms/${roomId}/messages?limit=30&afterCursor=${encodeURIComponent(
            expected[34].cursor
          )}`
        )
        .set('Authorization', `Bearer ${token}`);
      expect(afterNewest.status).toBe(200);
      expect(afterNewest.body).toEqual({ messages: [], hasMore: false, nextCursor: null });
    });

    it('returns empty page for initial load and cursor queries on an empty room', async () => {
      const validCursor = `2026-12-10T10:00:05.000Z|${makeOrderedObjectId(1).toString()}`;

      const initial = await request(app)
        .get(`/api/rooms/${roomId}/messages`)
        .set('Authorization', `Bearer ${token}`);
      expect(initial.status).toBe(200);
      expect(initial.body).toEqual({ messages: [], hasMore: false, nextCursor: null });

      const beforeRes = await request(app)
        .get(`/api/rooms/${roomId}/messages?beforeCursor=${encodeURIComponent(validCursor)}`)
        .set('Authorization', `Bearer ${token}`);
      expect(beforeRes.status).toBe(200);
      expect(beforeRes.body).toEqual({ messages: [], hasMore: false, nextCursor: null });

      const afterRes = await request(app)
        .get(`/api/rooms/${roomId}/messages?afterCursor=${encodeURIComponent(validCursor)}`)
        .set('Authorization', `Bearer ${token}`);
      expect(afterRes.status).toBe(200);
      expect(afterRes.body).toEqual({ messages: [], hasMore: false, nextCursor: null });
    });
  });

  describe('Strict cursor, roomId & limit validation [Review Focus #2]', () => {
    const malformedCursors = [
      '',
      'garbage',
      '2026-12-10T10:00:05.000Z',
      '2026-12-10T10:00:05.000Z|675303c19b4c5d6e7f890301|extra',
      '|675303c19b4c5d6e7f890301',
      '2026-12-10T10:00:05.000Z|',
      'not-a-date|675303c19b4c5d6e7f890301',
      '1702202400000|675303c19b4c5d6e7f890301',
      'Dec 10 2026|675303c19b4c5d6e7f890301',
      '2026-13-01T10:00:05.000Z|675303c19b4c5d6e7f890301',
      '2026-02-30T10:00:05.000Z|675303c19b4c5d6e7f890301',
      '2026-12-10T10:00:05.000Z|123456789012',
      '2026-12-10T10:00:05.000Z|abcdefghijkl',
      '2026-12-10T10:00:05.000Z|675303c19b4c5d6e7f89030',
      '2026-12-10T10:00:05.000Z|zzzzzzzzzzzzzzzzzzzzzzzz',
    ];

    it('rejects malformed beforeCursor and afterCursor values with 400 VALIDATION_ERROR', async () => {
      for (const bad of malformedCursors) {
        const beforeRes = await request(app)
          .get(`/api/rooms/${roomId}/messages?beforeCursor=${encodeURIComponent(bad)}`)
          .set('Authorization', `Bearer ${token}`);
        expect(beforeRes.status, `beforeCursor="${bad}"`).toBe(400);
        expect(beforeRes.body).toMatchObject({
          error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
        });

        const afterRes = await request(app)
          .get(`/api/rooms/${roomId}/messages?afterCursor=${encodeURIComponent(bad)}`)
          .set('Authorization', `Bearer ${token}`);
        expect(afterRes.status, `afterCursor="${bad}"`).toBe(400);
        expect(afterRes.body).toMatchObject({
          error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
        });
      }
    });

    it('rejects 12-char non-24-hex roomId path param with 400 VALIDATION_ERROR', async () => {
      const res = await request(app)
        .get('/api/rooms/123456789012/messages')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
      });
    });

    it('rejects out-of-range, non-integer, or empty limit values with 400 VALIDATION_ERROR', async () => {
      for (const badLimit of ['0', '-1', '101', '1.5', 'abc', '']) {
        const res = await request(app)
          .get(`/api/rooms/${roomId}/messages?limit=${encodeURIComponent(badLimit)}`)
          .set('Authorization', `Bearer ${token}`);

        expect(res.status, `limit="${badLimit}"`).toBe(400);
        expect(res.body).toMatchObject({
          error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
        });
      }
    });

    it('rejects simultaneous beforeCursor and afterCursor with 400 VALIDATION_ERROR', async () => {
      const validCursor = `2026-12-10T10:00:05.000Z|${makeOrderedObjectId(1).toString()}`;
      const res = await request(app)
        .get(
          `/api/rooms/${roomId}/messages?beforeCursor=${encodeURIComponent(
            validCursor
          )}&afterCursor=${encodeURIComponent(validCursor)}`
        )
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
      });
    });
  });
});
