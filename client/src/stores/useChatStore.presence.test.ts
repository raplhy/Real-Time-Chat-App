import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PresenceUser, RoomDTO, RoomJoinAck, UserDTO } from '../types/contracts';

type Listener = (...args: unknown[]) => void;

interface MockSocket {
  connected: boolean;
  on: ReturnType<typeof vi.fn>;
  off: ReturnType<typeof vi.fn>;
  emit: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  removeAllListeners: ReturnType<typeof vi.fn>;
  trigger: (event: string, ...args: unknown[]) => void;
}

const mockSockets = vi.hoisted(() => [] as MockSocket[]);
const mockIo = vi.hoisted(() =>
  vi.fn(() => {
    const listeners = new Map<string, Set<Listener>>();
    const socket: MockSocket = {
      connected: true,
      on: vi.fn((event: string, cb: Listener) => {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event)!.add(cb);
        return socket;
      }),
      off: vi.fn((event: string, cb?: Listener) => {
        if (!cb) listeners.delete(event);
        else listeners.get(event)?.delete(cb);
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
    };
    mockSockets.push(socket);
    return socket;
  })
);

vi.mock('socket.io-client', () => ({
  io: mockIo,
}));

const mockApiFetch = vi.hoisted(() => vi.fn());
const mockFetchRoomMessages = vi.hoisted(() => vi.fn());

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return {
    ...actual,
    apiFetch: mockApiFetch,
    fetchRoomMessages: mockFetchRoomMessages,
  };
});

import { socketService } from '../lib/socketService';
import { useAuthStore } from './useAuthStore';
import { useChatStore } from './useChatStore';

const ALEX: UserDTO = {
  id: 'u-alex',
  username: 'Alex',
  email: 'alex@demo.pulsechat.dev',
  avatarColor: '#0D9488',
  isDemo: true,
};

const MAYA: PresenceUser = {
  id: 'u-maya',
  username: 'Maya',
  avatarColor: '#2563EB',
};

const makeRoom = (id: string, slug: string, onlineCount = 0): RoomDTO => ({
  id,
  name: slug,
  slug,
  description: '',
  isDefault: slug === 'general',
  onlineCount,
  lastMessageAt: null,
  createdAt: '2026-12-10T00:00:00.000Z',
});

describe('Task 10: useChatStore & socketService live presence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSockets.length = 0;
    useAuthStore.setState({
      user: ALEX,
      token: 'jwt-alex',
      status: 'authenticated',
      authBanner: null,
    });
    useChatStore.getState().reset();
    mockFetchRoomMessages.mockResolvedValue({ messages: [], hasMore: false, nextCursor: null });
  });

  afterEach(() => {
    socketService.disconnect();
    useChatStore.getState().reset();
  });

  it('updates onlineUsersByRoom and onlineCountByRoom via store actions and socket events without cross-room leakage', () => {
    useChatStore.setState({
      rooms: [makeRoom('r1', 'general'), makeRoom('r2', 'random')],
      activeRoomId: 'r1',
    });

    socketService.connect('jwt-alex');
    const sock = mockSockets[0];
    sock.connected = true;

    // room:join ack hydrates active room presence
    sock.emit.mockImplementation((event: string, payload: { roomId: string }, ack?: (r: RoomJoinAck) => void) => {
      if (event === 'room:join' && ack) {
        ack({
          ok: true,
          roomId: payload.roomId,
          onlineUsers: [
            { id: ALEX.id, username: ALEX.username, avatarColor: ALEX.avatarColor },
            MAYA,
          ],
          typingUsers: [],
        });
      }
    });

    socketService.joinRoom('r1');
    expect(useChatStore.getState().onlineUsersByRoom['r1']).toHaveLength(2);
    expect(useChatStore.getState().onlineCountByRoom['r1']).toBe(2);
    expect(useChatStore.getState().onlineUsersByRoom['r2']).toBeUndefined();

    // presence:room_users updates target room only
    sock.trigger('presence:room_users', {
      roomId: 'r1',
      users: [MAYA],
      count: 1,
    });
    expect(useChatStore.getState().onlineUsersByRoom['r1']).toEqual([MAYA]);
    expect(useChatStore.getState().onlineCountByRoom['r1']).toBe(1);
    expect(useChatStore.getState().onlineCountByRoom['r2']).toBeUndefined();

    // room:presence_count updates global badge count; count 0 clears stale user list
    sock.trigger('room:presence_count', { roomId: 'r2', count: 4 });
    expect(useChatStore.getState().onlineCountByRoom['r2']).toBe(4);
    expect(useChatStore.getState().onlineCountByRoom['r1']).toBe(1);

    sock.trigger('room:presence_count', { roomId: 'r1', count: 0 });
    expect(useChatStore.getState().onlineCountByRoom['r1']).toBe(0);
    expect(useChatStore.getState().onlineUsersByRoom['r1']).toEqual([]);
  });

  it('reconciles fetchRooms without overwriting fresher live socket counts received mid-flight', async () => {
    let resolveFetch!: (val: { rooms: RoomDTO[] }) => void;
    mockApiFetch.mockImplementation(
      () =>
        new Promise<{ rooms: RoomDTO[] }>((resolve) => {
          resolveFetch = resolve;
        })
    );

    const fetchPromise = useChatStore.getState().fetchRooms();

    // Live socket update arrives for r1 while GET /api/rooms is in flight
    useChatStore.getState().setRoomOnlineCount('r1', 7);

    resolveFetch({
      rooms: [makeRoom('r1', 'general', 2), makeRoom('r2', 'random', 3)],
    });
    await fetchPromise;

    expect(useChatStore.getState().onlineCountByRoom['r1']).toBe(7);
    expect(useChatStore.getState().onlineCountByRoom['r2']).toBe(3);
  });

  it('clears onlineUsersByRoom and onlineCountByRoom on reset() and logout()', () => {
    useChatStore.getState().setRoomPresence('r1', [MAYA], 1);
    useChatStore.getState().setRoomOnlineCount('r2', 5);

    expect(useChatStore.getState().onlineCountByRoom).toEqual({ r1: 1, r2: 5 });
    expect(useChatStore.getState().onlineUsersByRoom['r1']).toEqual([MAYA]);

    useChatStore.getState().reset();
    expect(useChatStore.getState().onlineUsersByRoom).toEqual({});
    expect(useChatStore.getState().onlineCountByRoom).toEqual({});

    useChatStore.getState().setRoomPresence('r1', [MAYA], 1);
    useAuthStore.getState().logout();
    expect(useChatStore.getState().onlineUsersByRoom).toEqual({});
    expect(useChatStore.getState().onlineCountByRoom).toEqual({});
  });
});
