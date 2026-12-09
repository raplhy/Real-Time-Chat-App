import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as ioc, type Socket as ClientSocket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { attachSocketServer, createApp } from '../src/app';
import { AppError } from '../src/lib/AppError';
import { Message } from '../src/models/Message';
import { Room } from '../src/models/Room';
import { demoLogin, register } from '../src/services/authService';
import * as messageService from '../src/services/messageService';
import * as roomService from '../src/services/roomService';
import { seedDatabase } from '../src/services/seedService';
import { createSocketServer, type SocketServerBundle } from '../src/sockets';
import type {
  ClientToServerEvents,
  MessageDTO,
  MessageSendAck,
  RoomJoinAck,
  ServerToClientEvents,
} from '../src/types/contracts';

type TypedClientSocket = ClientSocket<ServerToClientEvents, ClientToServerEvents>;

function waitForConnect(socket: TypedClientSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    const onConnect = () => {
      socket.off('connect_error', onError);
      resolve();
    };
    const onError = (err: Error) => {
      socket.off('connect', onConnect);
      reject(err);
    };
    socket.once('connect', onConnect);
    socket.once('connect_error', onError);
  });
}

function emitRoomJoin(
  socket: TypedClientSocket,
  payload: { roomId: string }
): Promise<RoomJoinAck> {
  return new Promise((resolve, reject) => {
    socket.timeout(1500).emit('room:join', payload, (err: Error | null, ack: RoomJoinAck) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(ack);
    });
  });
}

function emitMessageSend(
  socket: TypedClientSocket,
  payload: unknown
): Promise<MessageSendAck> {
  return new Promise((resolve, reject) => {
    socket
      .timeout(1500)
      .emit(
        'message:send',
        payload as { roomId: string; content: string; clientMessageId: string },
        (err: Error | null, ack: MessageSendAck) => {
          if (err) {
            reject(err);
            return;
          }
          resolve(ack);
        }
      );
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('Socket.io Realtime Messaging & messageService.createMessage', () => {
  let app: ReturnType<typeof createApp>;
  let httpServer: http.Server;
  let socketBundle: SocketServerBundle;
  let baseUrl: string;
  let activeClients: TypedClientSocket[];

  const createClient = (token: string): TypedClientSocket => {
    const client: TypedClientSocket = ioc(baseUrl, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    activeClients.push(client);
    return client;
  };

  beforeEach(async () => {
    activeClients = [];
    app = createApp();
    httpServer = http.createServer(app);
    socketBundle = createSocketServer(httpServer);
    attachSocketServer(app, socketBundle.io);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    for (const client of activeClients) {
      client.removeAllListeners();
      client.disconnect();
    }
    activeClients = [];

    await socketBundle.cleanup();
    if (httpServer.listening) {
      await new Promise<void>((resolve, reject) => {
        httpServer.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });

  describe('NOT_IN_ROOM guard', () => {
    it('rejects message:send with NOT_IN_ROOM when not joined to any room or joined to a different room', async () => {
      await seedDatabase();
      const initialCount = await Message.countDocuments();
      const rooms = await roomService.listRooms();
      const general = rooms.find((r) => r.slug === 'general')!;
      const random = rooms.find((r) => r.slug === 'random')!;

      const { token } = await demoLogin('alex');

      const client = createClient(token);
      await waitForConnect(client);

      const notJoinedAck = await emitMessageSend(client, {
        roomId: general.id,
        content: 'Hello before join',
        clientMessageId: 'cid-before-join',
      });
      expect(notJoinedAck).toEqual({
        ok: false,
        error: { code: 'NOT_IN_ROOM', message: expect.any(String) },
      });

      const joinRandomAck = await emitRoomJoin(client, { roomId: random.id });
      expect(joinRandomAck.ok).toBe(true);

      const wrongRoomAck = await emitMessageSend(client, {
        roomId: general.id,
        content: 'Hello wrong room',
        clientMessageId: 'cid-wrong-room',
      });
      expect(wrongRoomAck).toEqual({
        ok: false,
        error: { code: 'NOT_IN_ROOM', message: expect.any(String) },
      });

      expect(await Message.countDocuments()).toBe(initialCount);
    });
  });

  describe('Payload validation & omitted ack safety', () => {
    it('rejects malformed payloads, non-string fields, control-char/whitespace content, and length violations with VALIDATION_ERROR', async () => {
      await seedDatabase();
      const initialCount = await Message.countDocuments();
      const rooms = await roomService.listRooms();
      const general = rooms.find((r) => r.slug === 'general')!;

      const { token } = await register({
        username: 'validator',
        email: 'validator@example.com',
        password: 'password123',
      });

      const client = createClient(token);
      await waitForConnect(client);
      const joinAck = await emitRoomJoin(client, { roomId: general.id });
      expect(joinAck.ok).toBe(true);

      const invalidPayloads: unknown[] = [
        null,
        'bad',
        {},
        { roomId: general.id, content: 123, clientMessageId: 'c1' },
        { roomId: general.id, content: '\u0000\u0007  \n\t', clientMessageId: 'c2' },
        { roomId: general.id, content: 'a'.repeat(2001), clientMessageId: 'c3' },
        { roomId: general.id, content: 'Valid content', clientMessageId: '   ' },
        { roomId: general.id, content: 'Valid content', clientMessageId: 'x'.repeat(65) },
      ];

      for (const payload of invalidPayloads) {
        const ack = await emitMessageSend(client, payload);
        expect(ack).toEqual({
          ok: false,
          error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
        });
      }

      expect(await Message.countDocuments()).toBe(initialCount);
    });

    it('handles omitted ack callback safely for both invalid and valid message:send events', async () => {
      await seedDatabase();
      const rooms = await roomService.listRooms();
      const general = rooms.find((r) => r.slug === 'general')!;

      const { token } = await register({
        username: 'noackuser',
        email: 'noack@example.com',
        password: 'password123',
      });

      const client = createClient(token);
      await waitForConnect(client);
      await emitRoomJoin(client, { roomId: general.id });

      const receivedPromise = new Promise<{ message: MessageDTO }>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timed out waiting for message:new')), 1500);
        client.once('message:new', (payload) => {
          clearTimeout(timer);
          resolve(payload);
        });
      });

      // Invalid payload without ack
      client.emit('message:send', null as unknown as {
        roomId: string;
        content: string;
        clientMessageId: string;
      });

      // Valid payload without ack
      client.emit('message:send', {
        roomId: general.id,
        content: 'Fire and forget message',
        clientMessageId: 'cid-no-ack',
      });

      const received = await receivedPromise;
      expect(received.message.content).toBe('Fire and forget message');
      expect(received.message.clientMessageId).toBe('cid-no-ack');
    });
  });

  describe('Persistence, monotonic Room.lastMessageAt, canonical DTO & broadcast', () => {
    it('persists message, updates Room.lastMessageAt monotonically, returns strict canonical DTO, and broadcasts message:new to room', async () => {
      await seedDatabase();
      const rooms = await roomService.listRooms();
      const general = rooms.find((r) => r.slug === 'general')!;

      const alex = await demoLogin('alex');
      const maya = await demoLogin('maya');

      const alexClient = createClient(alex.token);
      const mayaClient = createClient(maya.token);
      await Promise.all([waitForConnect(alexClient), waitForConnect(mayaClient)]);
      await Promise.all([
        emitRoomJoin(alexClient, { roomId: general.id }),
        emitRoomJoin(mayaClient, { roomId: general.id }),
      ]);

      const mayaReceivedPromise = new Promise<{ message: MessageDTO }>((resolve) => {
        mayaClient.once('message:new', (payload) => resolve(payload));
      });

      const ack = await emitMessageSend(alexClient, {
        roomId: general.id,
        content: 'Hello PulseChat!',
        clientMessageId: 'cid-canonical-1',
      });

      expect(ack.ok).toBe(true);
      if (!ack.ok) {
        throw new Error('Expected ok: true ack');
      }

      const msg = ack.message;
      expect(Object.keys(msg).sort()).toEqual([
        'clientMessageId',
        'content',
        'createdAt',
        'cursor',
        'id',
        'roomId',
        'sender',
      ]);
      expect(Object.keys(msg.sender).sort()).toEqual(['avatarColor', 'id', 'username']);
      expect(msg).not.toHaveProperty('_id');
      expect(msg).not.toHaveProperty('senderId');
      expect(msg).not.toHaveProperty('senderSnapshot');
      expect(msg).not.toHaveProperty('__v');
      expect(msg.roomId).toBe(general.id);
      expect(msg.clientMessageId).toBe('cid-canonical-1');
      expect(msg.content).toBe('Hello PulseChat!');
      expect(msg.sender).toEqual({
        id: alex.user.id,
        username: alex.user.username,
        avatarColor: alex.user.avatarColor,
      });
      expect(msg.cursor).toBe(`${msg.createdAt}|${msg.id}`);

      const mayaReceived = await mayaReceivedPromise;
      expect(mayaReceived).toEqual({ message: msg });

      const stored = await Message.findById(msg.id).lean();
      expect(stored).not.toBeNull();
      expect(stored?.content).toBe('Hello PulseChat!');

      const updatedRoom = await Room.findById(general.id).lean();
      expect(updatedRoom?.lastMessageAt?.toISOString()).toBe(msg.createdAt);

      // Verify $max monotonic update: if Room.lastMessageAt is already newer, sending does not move it backward
      const futureDate = new Date(Date.now() + 60_000);
      await Room.updateOne({ _id: general.id }, { $set: { lastMessageAt: futureDate } });

      const ack2 = await emitMessageSend(alexClient, {
        roomId: general.id,
        content: 'Second message while future lastMessageAt exists',
        clientMessageId: 'cid-canonical-2',
      });
      expect(ack2.ok).toBe(true);

      const roomAfterSecond = await Room.findById(general.id).lean();
      expect(roomAfterSecond?.lastMessageAt?.toISOString()).toBe(futureDate.toISOString());
    });
  });

  describe('Strict room isolation', () => {
    it('does not broadcast message:new to sockets joined to a different room', async () => {
      await seedDatabase();
      const rooms = await roomService.listRooms();
      const general = rooms.find((r) => r.slug === 'general')!;
      const random = rooms.find((r) => r.slug === 'random')!;

      const alex = await demoLogin('alex');
      const maya = await demoLogin('maya');

      const alexClient = createClient(alex.token);
      const mayaClient = createClient(maya.token);
      await Promise.all([waitForConnect(alexClient), waitForConnect(mayaClient)]);

      await emitRoomJoin(alexClient, { roomId: general.id });
      await emitRoomJoin(mayaClient, { roomId: general.id });
      await emitRoomJoin(mayaClient, { roomId: random.id });

      const mayaMessages: MessageDTO[] = [];
      mayaClient.on('message:new', ({ message }) => {
        mayaMessages.push(message);
      });

      const ack = await emitMessageSend(alexClient, {
        roomId: general.id,
        content: 'Only for #general',
        clientMessageId: 'cid-isolation-1',
      });
      expect(ack.ok).toBe(true);

      await delay(100);
      expect(mayaMessages).toHaveLength(0);
    });
  });

  describe('E11000 idempotency & cross-user collision', () => {
    it('deduplicates sequential same-sender retries with trimmed clientMessageId and broadcasts once', async () => {
      await seedDatabase();
      const rooms = await roomService.listRooms();
      const general = rooms.find((r) => r.slug === 'general')!;

      const alex = await demoLogin('alex');
      const maya = await demoLogin('maya');

      const alexClient = createClient(alex.token);
      const mayaClient = createClient(maya.token);
      await Promise.all([waitForConnect(alexClient), waitForConnect(mayaClient)]);
      await Promise.all([
        emitRoomJoin(alexClient, { roomId: general.id }),
        emitRoomJoin(mayaClient, { roomId: general.id }),
      ]);

      const mayaReceived: MessageDTO[] = [];
      mayaClient.on('message:new', ({ message }) => {
        mayaReceived.push(message);
      });

      const ack1 = await emitMessageSend(alexClient, {
        roomId: general.id,
        content: 'Idempotent sequential message',
        clientMessageId: 'cid-seq',
      });
      const ack2 = await emitMessageSend(alexClient, {
        roomId: general.id,
        content: 'Idempotent sequential message',
        clientMessageId: '  cid-seq  ',
      });

      expect(ack1.ok).toBe(true);
      expect(ack2.ok).toBe(true);
      if (!ack1.ok || !ack2.ok) {
        throw new Error('Expected both sequential acks to succeed');
      }

      expect(ack2.message.id).toBe(ack1.message.id);
      expect(ack2.isDuplicate).toBe(true);
      expect(ack2.message.clientMessageId).toBe('cid-seq');
      expect(await Message.countDocuments({ roomId: general.id, clientMessageId: 'cid-seq' })).toBe(
        1
      );

      await delay(100);
      expect(mayaReceived).toHaveLength(1);
      expect(mayaReceived[0].id).toBe(ack1.message.id);
    });

    it('deduplicates concurrent Promise.all retries from the same sender and broadcasts once', async () => {
      await seedDatabase();
      const rooms = await roomService.listRooms();
      const general = rooms.find((r) => r.slug === 'general')!;

      const alex = await demoLogin('alex');
      const maya = await demoLogin('maya');

      const alexClient = createClient(alex.token);
      const mayaClient = createClient(maya.token);
      await Promise.all([waitForConnect(alexClient), waitForConnect(mayaClient)]);
      await Promise.all([
        emitRoomJoin(alexClient, { roomId: general.id }),
        emitRoomJoin(mayaClient, { roomId: general.id }),
      ]);

      const mayaReceived: MessageDTO[] = [];
      mayaClient.on('message:new', ({ message }) => {
        mayaReceived.push(message);
      });

      const [ack1, ack2] = await Promise.all([
        emitMessageSend(alexClient, {
          roomId: general.id,
          content: 'Concurrent retry message',
          clientMessageId: 'cid-concurrent',
        }),
        emitMessageSend(alexClient, {
          roomId: general.id,
          content: 'Concurrent retry message',
          clientMessageId: 'cid-concurrent',
        }),
      ]);

      expect(ack1.ok).toBe(true);
      expect(ack2.ok).toBe(true);
      if (!ack1.ok || !ack2.ok) {
        throw new Error('Expected both concurrent acks to succeed');
      }

      expect(ack1.message.id).toBe(ack2.message.id);
      expect(
        await Message.countDocuments({ roomId: general.id, clientMessageId: 'cid-concurrent' })
      ).toBe(1);

      await delay(100);
      expect(mayaReceived).toHaveLength(1);
      expect(mayaReceived[0].id).toBe(ack1.message.id);
    });

    it('rejects cross-user clientMessageId collision with VALIDATION_ERROR on socket and 409 CONFLICT in messageService', async () => {
      await seedDatabase();
      const rooms = await roomService.listRooms();
      const general = rooms.find((r) => r.slug === 'general')!;

      const alex = await demoLogin('alex');
      const maya = await demoLogin('maya');

      const alexClient = createClient(alex.token);
      const mayaClient = createClient(maya.token);
      await Promise.all([waitForConnect(alexClient), waitForConnect(mayaClient)]);
      await Promise.all([
        emitRoomJoin(alexClient, { roomId: general.id }),
        emitRoomJoin(mayaClient, { roomId: general.id }),
      ]);

      const alexReceived: MessageDTO[] = [];
      alexClient.on('message:new', ({ message }) => {
        alexReceived.push(message);
      });

      const alexAck = await emitMessageSend(alexClient, {
        roomId: general.id,
        content: 'Alex original message',
        clientMessageId: 'cid-shared-collision',
      });
      expect(alexAck.ok).toBe(true);

      const mayaAck = await emitMessageSend(mayaClient, {
        roomId: general.id,
        content: 'Maya colliding message',
        clientMessageId: 'cid-shared-collision',
      });
      expect(mayaAck).toEqual({
        ok: false,
        error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
      });

      await delay(100);
      expect(alexReceived).toHaveLength(1);
      expect(alexReceived[0].sender.id).toBe(alex.user.id);

      let caughtError: unknown;
      try {
        await messageService.createMessage({
          roomId: general.id,
          sender: {
            id: maya.user.id,
            username: maya.user.username,
            avatarColor: maya.user.avatarColor,
          },
          content: 'Maya direct service call',
          clientMessageId: 'cid-shared-collision',
        });
      } catch (err) {
        caughtError = err;
      }
      expect(caughtError).toBeInstanceOf(AppError);
      expect((caughtError as AppError).statusCode).toBe(409);
      expect((caughtError as AppError).code).toBe('CONFLICT');
    });
  });

  describe('Plain-text sanitization & XSS safety', () => {
    it('collapses >3 consecutive newlines and preserves literal XSS characters without HTML entity encoding', async () => {
      await seedDatabase();
      const rooms = await roomService.listRooms();
      const general = rooms.find((r) => r.slug === 'general')!;

      const alex = await demoLogin('alex');

      const client = createClient(alex.token);
      await waitForConnect(client);
      await emitRoomJoin(client, { roomId: general.id });

      const newlineAck = await emitMessageSend(client, {
        roomId: general.id,
        content: 'Line 1\n\n\n\n\nLine 2',
        clientMessageId: 'cid-newlines',
      });
      expect(newlineAck.ok).toBe(true);
      if (!newlineAck.ok) {
        throw new Error('Expected ok: true ack for newlines');
      }
      expect(newlineAck.message.content).toBe('Line 1\n\n\nLine 2');

      const xssPayload = '<img src=x onerror=alert(1)> & "test"';
      const xssAck = await emitMessageSend(client, {
        roomId: general.id,
        content: xssPayload,
        clientMessageId: 'cid-xss',
      });
      expect(xssAck.ok).toBe(true);
      if (!xssAck.ok) {
        throw new Error('Expected ok: true ack for XSS payload');
      }
      expect(xssAck.message.content).toBe(xssPayload);

      const storedXss = await Message.findById(xssAck.message.id).lean();
      expect(storedXss?.content).toBe(xssPayload);
    });
  });
});
