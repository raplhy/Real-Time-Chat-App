import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as ioc, type Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { attachSocketServer, createApp } from '../src/app';
import { register } from '../src/services/authService';
import * as roomService from '../src/services/roomService';
import { seedDatabase } from '../src/services/seedService';
import { createSocketServer, type SocketServerBundle } from '../src/sockets';
import type {
  ClientToServerEvents,
  PresenceUser,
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

function waitForEvent<T>(
  socket: TypedClientSocket,
  event: keyof ServerToClientEvents,
  predicate?: (payload: T) => boolean,
  timeoutMs = 2000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler as never);
      reject(new Error(`Timed out waiting for event "${String(event)}"`));
    }, timeoutMs);

    const handler = (payload: T) => {
      if (!predicate || predicate(payload)) {
        clearTimeout(timer);
        socket.off(event, handler as never);
        resolve(payload);
      }
    };

    socket.on(event, handler as never);
  });
}

describe('Task 10: Multi-Tab Deduplicated Room Presence & Live REST Counts', () => {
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
    attachSocketServer(app, socketBundle.io, socketBundle.presenceStore);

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

  it('deduplicates multi-tab joins for the same user without leaking socketId or emitting redundant count change', async () => {
    await seedDatabase();
    const rooms = await roomService.listRooms();
    const general = rooms.find((r) => r.slug === 'general')!;

    const { token, user } = await register({
      username: 'multitab',
      email: 'multitab@example.com',
      password: 'password123',
    });
    const observerReg = await register({
      username: 'observer',
      email: 'observer@example.com',
      password: 'password123',
    });

    const observer = createClient(observerReg.token);
    const tab1 = createClient(token);
    const tab2 = createClient(token);
    await Promise.all([waitForConnect(observer), waitForConnect(tab1), waitForConnect(tab2)]);

    const countEvents: Array<{ roomId: string; count: number }> = [];
    observer.on('room:presence_count', (payload) => {
      if (payload.roomId === general.id) {
        countEvents.push(payload);
      }
    });

    const ack1 = await emitRoomJoin(tab1, { roomId: general.id });
    expect(ack1.ok).toBe(true);
    if (!ack1.ok) return;

    expect(ack1.onlineUsers).toHaveLength(1);
    expect(Object.keys(ack1.onlineUsers[0]).sort()).toEqual(['avatarColor', 'id', 'username']);
    expect(ack1.onlineUsers[0]).toEqual({
      id: user.id,
      username: user.username,
      avatarColor: user.avatarColor,
    });
    expect(socketBundle.presenceStore.getRoomCount(general.id)).toBe(1);

    await new Promise((r) => setTimeout(r, 50));
    expect(countEvents).toEqual([{ roomId: general.id, count: 1 }]);

    const ack2 = await emitRoomJoin(tab2, { roomId: general.id });
    expect(ack2.ok).toBe(true);
    if (!ack2.ok) return;

    expect(ack2.onlineUsers).toHaveLength(1);
    expect(Object.keys(ack2.onlineUsers[0]).sort()).toEqual(['avatarColor', 'id', 'username']);
    expect(socketBundle.presenceStore.getRoomCount(general.id)).toBe(1);

    await new Promise((r) => setTimeout(r, 50));
    expect(countEvents).toEqual([{ roomId: general.id, count: 1 }]);
  });

  it('isolates cross-room multi-tab sessions when one tab disconnects', async () => {
    await seedDatabase();
    const rooms = await roomService.listRooms();
    const general = rooms.find((r) => r.slug === 'general')!;
    const random = rooms.find((r) => r.slug === 'random')!;

    const { token } = await register({
      username: 'crossroom',
      email: 'crossroom@example.com',
      password: 'password123',
    });
    const observerReg = await register({
      username: 'crosswatch',
      email: 'crosswatch@example.com',
      password: 'password123',
    });

    const observer = createClient(observerReg.token);
    const tab1 = createClient(token);
    const tab2 = createClient(token);
    await Promise.all([waitForConnect(observer), waitForConnect(tab1), waitForConnect(tab2)]);

    await emitRoomJoin(tab1, { roomId: general.id });
    await emitRoomJoin(tab2, { roomId: random.id });

    expect(socketBundle.presenceStore.getRoomCount(general.id)).toBe(1);
    expect(socketBundle.presenceStore.getRoomCount(random.id)).toBe(1);

    const dropGeneralPromise = waitForEvent<{ roomId: string; count: number }>(
      observer,
      'room:presence_count',
      (p) => p.roomId === general.id && p.count === 0
    );

    tab1.disconnect();
    await dropGeneralPromise;

    expect(socketBundle.presenceStore.getRoomCount(general.id)).toBe(0);
    expect(socketBundle.presenceStore.getRoomCount(random.id)).toBe(1);
  });

  it('keeps user online when only one of two tabs in the same room leaves or disconnects', async () => {
    await seedDatabase();
    const rooms = await roomService.listRooms();
    const general = rooms.find((r) => r.slug === 'general')!;

    const { token, user } = await register({
      username: 'partialtab',
      email: 'partialtab@example.com',
      password: 'password123',
    });
    const watcherReg = await register({
      username: 'watcher',
      email: 'watcher@example.com',
      password: 'password123',
    });

    const watcher = createClient(watcherReg.token);
    const tab1 = createClient(token);
    const tab2 = createClient(token);
    await Promise.all([waitForConnect(watcher), waitForConnect(tab1), waitForConnect(tab2)]);

    await emitRoomJoin(tab1, { roomId: general.id });
    await emitRoomJoin(tab2, { roomId: general.id });

    const countDrops: Array<{ roomId: string; count: number }> = [];
    watcher.on('room:presence_count', (p) => {
      if (p.roomId === general.id && p.count === 0) {
        countDrops.push(p);
      }
    });

    const leaveAck = await emitRoomLeave(tab1, { roomId: general.id });
    expect(leaveAck).toEqual({ ok: true });

    await new Promise((r) => setTimeout(r, 50));
    expect(countDrops).toHaveLength(0);
    expect(socketBundle.presenceStore.getRoomCount(general.id)).toBe(1);
    expect(socketBundle.presenceStore.getRoomUsers(general.id)).toEqual([
      { id: user.id, username: user.username, avatarColor: user.avatarColor },
    ]);

    // Rejoin tab1 then disconnect tab1 — tab2 still keeps user online
    await emitRoomJoin(tab1, { roomId: general.id });
    tab1.disconnect();

    await new Promise((r) => setTimeout(r, 50));
    expect(countDrops).toHaveLength(0);
    expect(socketBundle.presenceStore.getRoomCount(general.id)).toBe(1);
  });

  it('broadcasts presence:room_users to room and room:presence_count globally on final tab switch, leave, or disconnect', async () => {
    await seedDatabase();
    const rooms = await roomService.listRooms();
    const general = rooms.find((r) => r.slug === 'general')!;
    const random = rooms.find((r) => r.slug === 'random')!;

    const aliceReg = await register({
      username: 'alice',
      email: 'alice@example.com',
      password: 'password123',
    });
    const bobReg = await register({
      username: 'bob',
      email: 'bob@example.com',
      password: 'password123',
    });
    const globalObserverReg = await register({
      username: 'globalobs',
      email: 'globalobs@example.com',
      password: 'password123',
    });

    const alice = createClient(aliceReg.token);
    const bob = createClient(bobReg.token);
    const globalObserver = createClient(globalObserverReg.token);
    await Promise.all([waitForConnect(alice), waitForConnect(bob), waitForConnect(globalObserver)]);

    // Bob stays in #general; globalObserver is not in any room
    await emitRoomJoin(bob, { roomId: general.id });
    await emitRoomJoin(alice, { roomId: general.id });
    expect(socketBundle.presenceStore.getRoomCount(general.id)).toBe(2);

    // 1) Alice switches from #general to #random
    const bobSwitchNotice = waitForEvent<{ roomId: string; users: PresenceUser[]; count: number }>(
      bob,
      'presence:room_users',
      (p) => p.roomId === general.id && p.count === 1
    );
    const globalSwitchOld = waitForEvent<{ roomId: string; count: number }>(
      globalObserver,
      'room:presence_count',
      (p) => p.roomId === general.id && p.count === 1
    );
    const globalSwitchNew = waitForEvent<{ roomId: string; count: number }>(
      globalObserver,
      'room:presence_count',
      (p) => p.roomId === random.id && p.count === 1
    );

    const switchAck = await emitRoomJoin(alice, { roomId: random.id });
    expect(switchAck.ok).toBe(true);

    const [bobPayload] = await Promise.all([bobSwitchNotice, globalSwitchOld, globalSwitchNew]);
    expect(bobPayload.users).toEqual([
      { id: bobReg.user.id, username: bobReg.user.username, avatarColor: bobReg.user.avatarColor },
    ]);

    // 2) Alice leaves #random explicitly
    const globalLeaveRandom = waitForEvent<{ roomId: string; count: number }>(
      globalObserver,
      'room:presence_count',
      (p) => p.roomId === random.id && p.count === 0
    );
    await emitRoomLeave(alice, { roomId: random.id });
    await globalLeaveRandom;

    // 3) Bob disconnects from #general
    const globalDisconnectGeneral = waitForEvent<{ roomId: string; count: number }>(
      globalObserver,
      'room:presence_count',
      (p) => p.roomId === general.id && p.count === 0
    );
    bob.disconnect();
    await globalDisconnectGeneral;

    expect(socketBundle.presenceStore.getRoomUsers(general.id)).toEqual([]);
    expect(socketBundle.presenceStore.getRoomUsers(random.id)).toEqual([]);
  });

  it('injects live onlineCount into GET /api/rooms and falls back to 0 when socket server is not attached', async () => {
    await seedDatabase();
    const rooms = await roomService.listRooms();
    const general = rooms.find((r) => r.slug === 'general')!;

    const { token } = await register({
      username: 'restcheck',
      email: 'restcheck@example.com',
      password: 'password123',
    });

    const client = createClient(token);
    await waitForConnect(client);
    await emitRoomJoin(client, { roomId: general.id });

    const res = await request(app).get('/api/rooms').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const body = res.body as { rooms: RoomDTO[] };
    const generalDto = body.rooms.find((r) => r.id === general.id);
    expect(generalDto?.onlineCount).toBe(1);

    // REST-only createApp() without attachSocketServer
    const restOnlyApp = createApp();
    const restOnlyRes = await request(restOnlyApp)
      .get('/api/rooms')
      .set('Authorization', `Bearer ${token}`);
    expect(restOnlyRes.status).toBe(200);
    const restOnlyBody = restOnlyRes.body as { rooms: RoomDTO[] };
    expect(restOnlyBody.rooms.every((r) => r.onlineCount === 0)).toBe(true);
  });
});
