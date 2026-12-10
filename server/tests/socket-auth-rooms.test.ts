import http from 'node:http';
import type { AddressInfo } from 'node:net';
import jwt from 'jsonwebtoken';
import { io as ioc, type Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { attachSocketServer, createApp } from '../src/app';
import { env } from '../src/config/env';
import { User } from '../src/models/User';
import { register } from '../src/services/authService';
import { seedDatabase } from '../src/services/seedService';
import * as roomService from '../src/services/roomService';
import { createSocketServer, type SocketServerBundle } from '../src/sockets';
import type {
  ClientToServerEvents,
  RoomDTO,
  RoomJoinAck,
  RoomLeaveAck,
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

function waitForConnectError(socket: TypedClientSocket): Promise<Error> {
  return new Promise((resolve, reject) => {
    const onConnect = () => {
      socket.off('connect_error', onError);
      reject(new Error('Expected connect_error but socket connected'));
    };
    const onError = (err: Error) => {
      socket.off('connect', onConnect);
      resolve(err);
    };
    socket.once('connect', onConnect);
    socket.once('connect_error', onError);
  });
}

function emitRoomJoin(
  socket: TypedClientSocket,
  payload: { roomId: string }
): Promise<RoomJoinAck> {
  return new Promise((resolve) => {
    socket.emit('room:join', payload, (ack) => {
      resolve(ack);
    });
  });
}

function emitRoomLeave(
  socket: TypedClientSocket,
  payload: { roomId: string }
): Promise<RoomLeaveAck> {
  return new Promise((resolve) => {
    socket.emit('room:leave', payload, (ack) => {
      resolve(ack);
    });
  });
}

describe('Socket.io Auth, Single-Room Lifecycle & room:created Broadcast', () => {
  let app: ReturnType<typeof createApp>;
  let httpServer: http.Server;
  let socketBundle: SocketServerBundle;
  let baseUrl: string;
  let activeClients: TypedClientSocket[];

  const createClient = (auth?: Record<string, unknown>): TypedClientSocket => {
    const client: TypedClientSocket = ioc(baseUrl, {
      auth,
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

  describe('Handshake JWT Authentication', () => {
    it('rejects handshake with AUTH_REQUIRED when token is missing or empty', async () => {
      const noAuthClient = createClient();
      const errMissing = await waitForConnectError(noAuthClient);
      expect(errMissing.message).toBe('AUTH_REQUIRED');

      const emptyTokenClient = createClient({ token: '   ' });
      const errEmpty = await waitForConnectError(emptyTokenClient);
      expect(errEmpty.message).toBe('AUTH_REQUIRED');
    });

    it('rejects handshake with AUTH_INVALID for malformed, wrong-secret, or sub-less tokens', async () => {
      const malformedClient = createClient({ token: 'not.a.valid.jwt' });
      expect((await waitForConnectError(malformedClient)).message).toBe('AUTH_INVALID');

      const wrongSecretToken = jwt.sign(
        { sub: '507f1f77bcf86cd799439011' },
        'wrong-secret-key-at-least-32-characters-long',
        { algorithm: 'HS256', expiresIn: '1h' }
      );
      const wrongSecretClient = createClient({ token: wrongSecretToken });
      expect((await waitForConnectError(wrongSecretClient)).message).toBe('AUTH_INVALID');

      const missingSubToken = jwt.sign({ role: 'user' }, env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '1h',
      });
      const missingSubClient = createClient({ token: missingSubToken });
      expect((await waitForConnectError(missingSubClient)).message).toBe('AUTH_INVALID');

      const invalidObjectIdSubToken = jwt.sign({ sub: 'not-an-object-id' }, env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '1h',
      });
      const invalidSubClient = createClient({ token: invalidObjectIdSubToken });
      expect((await waitForConnectError(invalidSubClient)).message).toBe('AUTH_INVALID');
    });

    it('rejects handshake with AUTH_EXPIRED when JWT is expired', async () => {
      const { user } = await register({
        username: 'expireduser',
        email: 'expired@example.com',
        password: 'password123',
      });
      const expiredToken = jwt.sign({ sub: user.id }, env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '-10s',
      });

      const client = createClient({ token: expiredToken });
      const err = await waitForConnectError(client);
      expect(err.message).toBe('AUTH_EXPIRED');
    });

    it('rejects handshake with AUTH_INVALID for a valid unexpired JWT belonging to a deleted user (Review Focus #3)', async () => {
      const { token, user } = await register({
        username: 'ghostuser',
        email: 'ghost@example.com',
        password: 'password123',
      });
      await User.findByIdAndDelete(user.id);

      const client = createClient({ token });
      const err = await waitForConnectError(client);
      expect(err.message).toBe('AUTH_INVALID');
    });

    it('accepts valid JWT and binds socket.data.user and currentRoomId = null', async () => {
      const { token, user } = await register({
        username: 'validuser',
        email: 'valid@example.com',
        password: 'password123',
      });

      const client = createClient({ token });
      await waitForConnect(client);

      expect(client.id).toBeDefined();
      const serverSocket = socketBundle.io.sockets.sockets.get(client.id!);
      expect(serverSocket).toBeDefined();
      expect(serverSocket?.data.user).toEqual({
        id: user.id,
        username: user.username,
        avatarColor: user.avatarColor,
      });
      expect(serverSocket?.data.currentRoomId).toBeNull();
    });
  });

  describe('Single-Room room:join and room:leave', () => {
    it('validates payloads and ObjectIds on room:join', async () => {
      const { token } = await register({
        username: 'joinvalidator',
        email: 'joinvalidator@example.com',
        password: 'password123',
      });
      const client = createClient({ token });
      await waitForConnect(client);

      const nullAck = await emitRoomJoin(client, null as unknown as { roomId: string });
      expect(nullAck).toEqual({
        ok: false,
        error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
      });

      const emptyObjAck = await emitRoomJoin(client, {} as unknown as { roomId: string });
      expect(emptyObjAck).toEqual({
        ok: false,
        error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
      });

      const numberIdAck = await emitRoomJoin(
        client,
        { roomId: 123 } as unknown as { roomId: string }
      );
      expect(numberIdAck).toEqual({
        ok: false,
        error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
      });

      const malformedIdAck = await emitRoomJoin(client, { roomId: 'not-an-object-id' });
      expect(malformedIdAck).toEqual({
        ok: false,
        error: { code: 'VALIDATION_ERROR', message: expect.any(String) },
      });

      const notFoundAck = await emitRoomJoin(client, { roomId: '000000000000000000000000' });
      expect(notFoundAck).toEqual({
        ok: false,
        error: { code: 'NOT_FOUND', message: expect.any(String) },
      });
    });

    it('joins a room, atomically leaves previous room on switch, and handles idempotent rejoin', async () => {
      await seedDatabase();
      const rooms = await roomService.listRooms();
      const general = rooms.find((r) => r.slug === 'general')!;
      const random = rooms.find((r) => r.slug === 'random')!;

      const { token, user } = await register({
        username: 'roomswitcher',
        email: 'switcher@example.com',
        password: 'password123',
      });
      const client = createClient({ token });
      await waitForConnect(client);

      const serverSocket = socketBundle.io.sockets.sockets.get(client.id!)!;
      const expectedUser = {
        id: user.id,
        username: user.username,
        avatarColor: user.avatarColor,
      };

      const join1 = await emitRoomJoin(client, { roomId: general.id });
      expect(join1).toEqual({
        ok: true,
        roomId: general.id,
        onlineUsers: [expectedUser],
        typingUsers: [],
      });
      expect(serverSocket.data.currentRoomId).toBe(general.id);
      expect(serverSocket.rooms.has(general.id)).toBe(true);

      // Idempotent rejoin of active room
      const rejoin = await emitRoomJoin(client, { roomId: general.id });
      expect(rejoin).toEqual({
        ok: true,
        roomId: general.id,
        onlineUsers: [expectedUser],
        typingUsers: [],
      });
      expect(serverSocket.data.currentRoomId).toBe(general.id);
      expect(serverSocket.rooms.has(general.id)).toBe(true);

      // Switch to #random — must leave #general atomically
      const join2 = await emitRoomJoin(client, { roomId: random.id });
      expect(join2).toEqual({
        ok: true,
        roomId: random.id,
        onlineUsers: [expectedUser],
        typingUsers: [],
      });
      expect(serverSocket.data.currentRoomId).toBe(random.id);
      expect(serverSocket.rooms.has(general.id)).toBe(false);
      expect(serverSocket.rooms.has(random.id)).toBe(true);
    });

    it('serializes rapid concurrent room:join calls so only one room remains joined', async () => {
      await seedDatabase();
      const rooms = await roomService.listRooms();
      const general = rooms.find((r) => r.slug === 'general')!;
      const random = rooms.find((r) => r.slug === 'random')!;
      const engineering = rooms.find((r) => r.slug === 'engineering')!;

      const { token } = await register({
        username: 'racer',
        email: 'racer@example.com',
        password: 'password123',
      });
      const client = createClient({ token });
      await waitForConnect(client);

      const serverSocket = socketBundle.io.sockets.sockets.get(client.id!)!;

      const [ack1, ack2, ack3] = await Promise.all([
        emitRoomJoin(client, { roomId: general.id }),
        emitRoomJoin(client, { roomId: random.id }),
        emitRoomJoin(client, { roomId: engineering.id }),
      ]);

      expect(ack1.ok).toBe(true);
      expect(ack2.ok).toBe(true);
      expect(ack3.ok).toBe(true);

      expect(serverSocket.data.currentRoomId).toBe(engineering.id);
      // socket.rooms always includes socket.id plus the single joined room
      const joinedRooms = [...serverSocket.rooms].filter((r) => r !== serverSocket.id);
      expect(joinedRooms).toEqual([engineering.id]);
    });

    it('handles room:join and room:leave safely when ack callback is omitted, and leaves active room cleanly', async () => {
      await seedDatabase();
      const rooms = await roomService.listRooms();
      const general = rooms.find((r) => r.slug === 'general')!;
      const random = rooms.find((r) => r.slug === 'random')!;

      const { token } = await register({
        username: 'leaver',
        email: 'leaver@example.com',
        password: 'password123',
      });
      const client = createClient({ token });
      await waitForConnect(client);
      const serverSocket = socketBundle.io.sockets.sockets.get(client.id!)!;

      // Emit room:join without ack
      client.emit('room:join', { roomId: general.id });
      // Follow with an acked join so the serialized queue flushes cleanly
      const joinRandom = await emitRoomJoin(client, { roomId: random.id });
      expect(joinRandom.ok).toBe(true);
      expect(serverSocket.data.currentRoomId).toBe(random.id);
      expect(serverSocket.rooms.has(general.id)).toBe(false);
      expect(serverSocket.rooms.has(random.id)).toBe(true);

      // Leave with ack
      const leaveAck = await emitRoomLeave(client, { roomId: random.id });
      expect(leaveAck).toEqual({ ok: true });
      expect(serverSocket.data.currentRoomId).toBeNull();
      expect(serverSocket.rooms.has(random.id)).toBe(false);

      // Rejoin and leave without ack
      await emitRoomJoin(client, { roomId: general.id });
      expect(serverSocket.data.currentRoomId).toBe(general.id);
      client.emit('room:leave', { roomId: general.id });

      // Flush queue via another acked call
      const secondLeave = await emitRoomLeave(client, { roomId: general.id });
      expect(secondLeave).toEqual({ ok: true });
      expect(serverSocket.data.currentRoomId).toBeNull();
      expect(serverSocket.rooms.has(general.id)).toBe(false);
    });
  });

  describe('POST /api/rooms -> room:created Broadcast', () => {
    it('broadcasts room:created to all authenticated sockets even when not in any room', async () => {
      const { token: creatorToken } = await register({
        username: 'creator',
        email: 'creator@example.com',
        password: 'password123',
      });
      const { token: listenerToken } = await register({
        username: 'listener',
        email: 'listener@example.com',
        password: 'password123',
      });

      const listenerClient = createClient({ token: listenerToken });
      await waitForConnect(listenerClient);

      const receivedPromise = new Promise<{ room: RoomDTO }>((resolve) => {
        listenerClient.once('room:created', (payload) => resolve(payload));
      });

      const res = await request(app)
        .post('/api/rooms')
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({ name: 'Design Systems', description: 'UI tokens and components' });

      expect(res.status).toBe(201);
      const createdRoom = (res.body as { room: RoomDTO }).room;

      const eventPayload = await receivedPromise;
      expect(eventPayload).toEqual({ room: createdRoom });
    });
  });
});
