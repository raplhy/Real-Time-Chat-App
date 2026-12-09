import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MessageDTO, MessageSendAck, RoomDTO } from '../types/contracts';

type Listener = (...args: unknown[]) => void;

interface MockSocket {
  connected: boolean;
  on: ReturnType<typeof vi.fn>;
  off: ReturnType<typeof vi.fn>;
  emit: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  removeAllListeners: ReturnType<typeof vi.fn>;
  trigger: (event: string, ...args: unknown[]) => void;
  listenerCount: (event: string) => number;
}

const mockSockets = vi.hoisted(() => [] as MockSocket[]);
const mockIo = vi.hoisted(() =>
  vi.fn(() => {
    const listeners = new Map<string, Set<Listener>>();
    const socket: MockSocket = {
      connected: false,
      on: vi.fn((event: string, cb: Listener) => {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event)!.add(cb);
        return socket;
      }),
      off: vi.fn((event: string, cb?: Listener) => {
        if (!cb) {
          listeners.delete(event);
        } else {
          listeners.get(event)?.delete(cb);
        }
        return socket;
      }),
      emit: vi.fn(),
      disconnect: vi.fn(() => {
        socket.connected = false;
        return socket;
      }),
      removeAllListeners: vi.fn(() => {
        listeners.clear();
        return socket;
      }),
      trigger: (event: string, ...args: unknown[]) => {
        for (const cb of [...(listeners.get(event) ?? [])]) {
          cb(...args);
        }
      },
      listenerCount: (event: string) => listeners.get(event)?.size ?? 0,
    };
    mockSockets.push(socket);
    return socket;
  })
);

vi.mock('socket.io-client', () => ({
  io: mockIo,
}));

import { socketService } from './socketService';
import { useChatStore } from '../stores/useChatStore';
import { useSocketStore } from '../stores/useSocketStore';

const makeRoom = (id: string, slug: string): RoomDTO => ({
  id,
  name: slug,
  slug,
  description: '',
  isDefault: false,
  onlineCount: 0,
  lastMessageAt: null,
  createdAt: '2026-12-09T00:00:00.000Z',
});

const makeMsg = (id: string, roomId: string): MessageDTO => ({
  id,
  roomId,
  clientMessageId: `cid-${id}`,
  sender: { id: 'u1', username: 'Alex', avatarColor: '#0D9488' },
  content: `hello ${id}`,
  createdAt: '2026-12-09T10:00:00.000Z',
  cursor: `2026-12-09T10:00:00.000Z|${id}`,
});

describe('Task 8: socketService lifecycle, auto room:join, offline guard & 10s ack timeout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSockets.length = 0;
    socketService.disconnect();
    useSocketStore.getState().reset();
    useChatStore.getState().reset();
  });

  afterEach(() => {
    socketService.disconnect();
    vi.useRealTimers();
  });

  it('prevents duplicate listeners across repeated connect/disconnect cycles (StrictMode safe)', () => {
    socketService.connect('token-1');
    const first = mockSockets[0];
    socketService.disconnect();
    expect(first.removeAllListeners).toHaveBeenCalledTimes(1);
    expect(first.disconnect).toHaveBeenCalledTimes(1);

    socketService.connect('token-1');
    const second = mockSockets[1];
    // Repeated connect with same token does not duplicate listeners
    socketService.connect('token-1');
    expect(mockSockets).toHaveLength(2);
    expect(second.listenerCount('message:new')).toBe(1);
    expect(second.listenerCount('room:created')).toBe(1);

    const incomingMsg = makeMsg('m1', 'r1');
    second.trigger('message:new', { message: incomingMsg });
    expect(useChatStore.getState().messagesByRoom['r1'].items).toHaveLength(1);

    const newRoom = makeRoom('r9', 'design');
    second.trigger('room:created', { room: newRoom });
    expect(useChatStore.getState().rooms.filter((r) => r.id === 'r9')).toHaveLength(1);
  });

  it('auto-emits room:join on every connect event when activeRoomId is set', () => {
    useChatStore.setState({ activeRoomId: 'room-general' });

    socketService.connect('token-1');
    const sock = mockSockets[0];
    sock.connected = true;
    sock.trigger('connect');

    expect(useSocketStore.getState()).toMatchObject({
      status: 'connected',
      hasConnectedOnce: true,
      lastDisconnectReason: null,
    });
    expect(sock.emit).toHaveBeenCalledWith('room:join', { roomId: 'room-general' }, expect.any(Function));

    // Simulate reconnect
    sock.connected = false;
    sock.trigger('disconnect', 'transport close');
    expect(useSocketStore.getState()).toMatchObject({
      status: 'reconnecting',
      lastDisconnectReason: 'transport close',
    });

    sock.emit.mockClear();
    sock.connected = true;
    sock.trigger('connect');
    expect(sock.emit).toHaveBeenCalledWith('room:join', { roomId: 'room-general' }, expect.any(Function));
  });

  it('does not call socket.emit when sendMessage is called while disconnected', () => {
    socketService.connect('token-1');
    const sock = mockSockets[0];
    sock.connected = false;

    const onAck = vi.fn();
    socketService.sendMessage(
      { roomId: 'r1', content: 'offline', clientMessageId: 'cid-off' },
      onAck
    );

    expect(sock.emit).not.toHaveBeenCalled();
    expect(onAck).toHaveBeenCalledTimes(1);
    expect(onAck).toHaveBeenCalledWith({
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Offline — click Retry once reconnected',
      },
    });
  });

  it('fires TIMEOUT ack at 10_000ms if server never acks and ignores late ack afterwards', () => {
    vi.useFakeTimers();
    socketService.connect('token-1');
    const sock = mockSockets[0];
    sock.connected = true;

    let serverAckCb: ((res: MessageSendAck) => void) | undefined;
    sock.emit.mockImplementation(
      (event: string, _payload: unknown, ack?: (res: MessageSendAck) => void) => {
        if (event === 'message:send') serverAckCb = ack;
      }
    );

    const onAck = vi.fn();
    socketService.sendMessage(
      { roomId: 'r1', content: 'timeout test', clientMessageId: 'cid-to' },
      onAck
    );

    vi.advanceTimersByTime(9_999);
    expect(onAck).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onAck).toHaveBeenCalledTimes(1);
    expect(onAck).toHaveBeenCalledWith({
      ok: false,
      error: {
        code: 'TIMEOUT',
        message: 'Message timed out — click Retry',
      },
    });
    expect(vi.getTimerCount()).toBe(0);

    // Late server ack after timeout must be ignored
    serverAckCb?.({ ok: true, message: makeMsg('m-late', 'r1') });
    expect(onAck).toHaveBeenCalledTimes(1);
  });

  it('clears the 10_000ms timer immediately on timely ack with zero dangling timers', () => {
    vi.useFakeTimers();
    socketService.connect('token-1');
    const sock = mockSockets[0];
    sock.connected = true;

    let serverAckCb: ((res: MessageSendAck) => void) | undefined;
    sock.emit.mockImplementation(
      (event: string, _payload: unknown, ack?: (res: MessageSendAck) => void) => {
        if (event === 'message:send') serverAckCb = ack;
      }
    );

    const onAck = vi.fn();
    socketService.sendMessage(
      { roomId: 'r1', content: 'fast ack', clientMessageId: 'cid-fast' },
      onAck
    );

    expect(vi.getTimerCount()).toBe(1);
    const canonical = makeMsg('m-fast', 'r1');
    serverAckCb?.({ ok: true, message: canonical });

    expect(onAck).toHaveBeenCalledTimes(1);
    expect(onAck).toHaveBeenCalledWith({ ok: true, message: canonical });
    expect(vi.getTimerCount()).toBe(0);
  });
});
