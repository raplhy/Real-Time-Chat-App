import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientMessage, MessageDTO, RoomDTO, UserDTO } from '../types/contracts';

const mockSocketService = vi.hoisted(() => ({
  connect: vi.fn(),
  disconnect: vi.fn(),
  isConnected: vi.fn<() => boolean>(() => true),
  joinRoom: vi.fn(),
  leaveRoom: vi.fn(),
  sendMessage: vi.fn(),
  emitTypingStart: vi.fn(),
  emitTypingStop: vi.fn(),
}));

vi.mock('../lib/socketService', () => ({
  socketService: mockSocketService,
}));

import { useAuthStore } from './useAuthStore';
import { useChatStore } from './useChatStore';

const ALEX: UserDTO = {
  id: 'u-alex',
  username: 'Alex',
  email: 'alex@demo.pulsechat.dev',
  avatarColor: '#0D9488',
  isDemo: true,
};

const makeRoom = (id: string, slug: string): RoomDTO => ({
  id,
  name: slug,
  slug,
  description: '',
  isDefault: true,
  onlineCount: 1,
  lastMessageAt: null,
  createdAt: '2026-12-07T00:00:00.000Z',
});

const makeMsg = (
  index: number,
  roomId = 'r1',
  clientMessageId?: string,
  content?: string
): MessageDTO => {
  const id = String(index).padStart(24, '0');
  const createdAt = new Date(Date.parse('2026-12-10T10:00:00.000Z') + index * 1000).toISOString();
  return {
    id,
    roomId,
    clientMessageId: clientMessageId ?? `cid-${index}`,
    sender: { id: ALEX.id, username: ALEX.username, avatarColor: ALEX.avatarColor },
    content: content ?? `Message ${index}`,
    createdAt,
    cursor: `${createdAt}|${id}`,
  };
};

const toSent = (m: MessageDTO): ClientMessage => ({ ...m, status: 'sent' });

const okJson = (body: unknown) => ({
  ok: true,
  json: async () => body,
});

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Task 9: useChatStore loadOlderMessages & syncMissedMessages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSocketService.isConnected.mockReturnValue(true);
    useAuthStore.setState({
      user: ALEX,
      token: 'jwt-alex',
      status: 'authenticated',
      authBanner: null,
    });
    useChatStore.getState().reset();
    useChatStore.setState({
      rooms: [makeRoom('r1', 'general'), makeRoom('r2', 'random')],
      activeRoomId: 'r1',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('loadOlderMessages', () => {
    it('fetches with URL-encoded beforeCursor and limit=30, prepends deduplicated older messages without changing newestCursor, and clears hasMoreOlder on final page', async () => {
      const m6 = makeMsg(6);
      const m7 = makeMsg(7);
      const m4 = makeMsg(4);
      const m5 = makeMsg(5);

      useChatStore.setState({
        messagesByRoom: {
          r1: {
            items: [toSent(m6), toSent(m7)],
            oldestCursor: m6.cursor,
            newestCursor: m7.cursor,
            hasMoreOlder: true,
            loadingInitial: false,
            loadingOlder: false,
            error: null,
            initialized: true,
          },
        },
      });

      const fetchMock = vi.fn().mockResolvedValue(
        okJson({
          // Include m6 intentionally to verify deduplication
          messages: [m4, m5, m6],
          hasMore: false,
          nextCursor: null,
        })
      );
      vi.stubGlobal('fetch', fetchMock);

      await useChatStore.getState().loadOlderMessages('r1');

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const calledUrl = fetchMock.mock.calls[0][0] as string;
      const parsed = new URL(calledUrl);
      expect(parsed.pathname).toBe('/api/rooms/r1/messages');
      expect(parsed.searchParams.get('limit')).toBe('30');
      expect(parsed.searchParams.get('beforeCursor')).toBe(m6.cursor);
      expect(calledUrl).toContain(`beforeCursor=${encodeURIComponent(m6.cursor)}`);

      const slice = useChatStore.getState().messagesByRoom['r1'];
      expect(slice.items.map((m) => m.id)).toEqual([m4.id, m5.id, m6.id, m7.id]);
      expect(slice.oldestCursor).toBe(m4.cursor);
      expect(slice.newestCursor).toBe(m7.cursor);
      expect(slice.hasMoreOlder).toBe(false);
      expect(slice.loadingOlder).toBe(false);
      expect(slice.error).toBeNull();
    });

    it('preserves upward paginated history beyond 300 messages without altering newestCursor while live receiveMessage stays capped at 300', async () => {
      const initial300 = Array.from({ length: 300 }, (_, i) => makeMsg(i + 31)); // M31..M330
      const older30 = Array.from({ length: 30 }, (_, i) => makeMsg(i + 1)); // M1..M30

      useChatStore.setState({
        messagesByRoom: {
          r1: {
            items: initial300.map(toSent),
            oldestCursor: initial300[0].cursor,
            newestCursor: initial300[299].cursor,
            hasMoreOlder: true,
            loadingInitial: false,
            loadingOlder: false,
            error: null,
            initialized: true,
          },
        },
      });

      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          okJson({
            messages: older30,
            hasMore: false,
            nextCursor: null,
          })
        )
      );

      await useChatStore.getState().loadOlderMessages('r1');

      let slice = useChatStore.getState().messagesByRoom['r1'];
      expect(slice.items).toHaveLength(330);
      expect(slice.items[0].id).toBe(older30[0].id);
      expect(slice.items[329].id).toBe(initial300[299].id);
      expect(slice.oldestCursor).toBe(older30[0].cursor);
      expect(slice.newestCursor).toBe(initial300[299].cursor);
      expect(slice.hasMoreOlder).toBe(false);

      // Subsequent live receiveMessage remains capped at 300
      const liveMsg = makeMsg(331);
      useChatStore.getState().receiveMessage(liveMsg);
      slice = useChatStore.getState().messagesByRoom['r1'];
      expect(slice.items).toHaveLength(300);
      expect(slice.items[0].id).toBe(initial300[1].id); // M32
      expect(slice.items[299].id).toBe(liveMsg.id); // M331
      expect(slice.hasMoreOlder).toBe(true);
    });

    it('guards against duplicate concurrent fetches while loadingOlder is true', async () => {
      const m10 = makeMsg(10);
      useChatStore.setState({
        messagesByRoom: {
          r1: {
            items: [toSent(m10)],
            oldestCursor: m10.cursor,
            newestCursor: m10.cursor,
            hasMoreOlder: true,
            loadingInitial: false,
            loadingOlder: false,
            error: null,
            initialized: true,
          },
        },
      });

      const deferred = createDeferred<ReturnType<typeof okJson>>();
      const fetchMock = vi.fn().mockReturnValue(deferred.promise);
      vi.stubGlobal('fetch', fetchMock);

      const p1 = useChatStore.getState().loadOlderMessages('r1');
      expect(useChatStore.getState().messagesByRoom['r1'].loadingOlder).toBe(true);

      const p2 = useChatStore.getState().loadOlderMessages('r1');
      expect(fetchMock).toHaveBeenCalledTimes(1);

      deferred.resolve(okJson({ messages: [makeMsg(9)], hasMore: false, nextCursor: null }));
      await Promise.all([p1, p2]);

      expect(useChatStore.getState().messagesByRoom['r1'].loadingOlder).toBe(false);
      expect(useChatStore.getState().messagesByRoom['r1'].items).toHaveLength(2);
    });

    it('discards stale responses if roomSwitchSeq changes, room switches mid-flight, or reset runs mid-flight and clears loadingOlder', async () => {
      const m10 = makeMsg(10);
      const seedRoom = () => {
        useChatStore.setState({
          rooms: [makeRoom('r1', 'general'), makeRoom('r2', 'random')],
          activeRoomId: 'r1',
          messagesByRoom: {
            r1: {
              items: [toSent(m10)],
              oldestCursor: m10.cursor,
              newestCursor: m10.cursor,
              hasMoreOlder: true,
              loadingInitial: false,
              loadingOlder: false,
              error: null,
              initialized: true,
            },
            r2: {
              items: [],
              oldestCursor: null,
              newestCursor: null,
              hasMoreOlder: false,
              loadingInitial: false,
              loadingOlder: false,
              error: null,
              initialized: true,
            },
          },
        });
      };

      // Case 1: switch rooms mid-flight
      seedRoom();
      const d1 = createDeferred<ReturnType<typeof okJson>>();
      vi.stubGlobal('fetch', vi.fn().mockReturnValue(d1.promise));

      const pSwitch = useChatStore.getState().loadOlderMessages('r1');
      await useChatStore.getState().switchRoom('r2');
      d1.resolve(okJson({ messages: [makeMsg(9)], hasMore: false, nextCursor: null }));
      await pSwitch;

      expect(useChatStore.getState().messagesByRoom['r1'].items.map((m) => m.id)).toEqual([m10.id]);
      expect(useChatStore.getState().messagesByRoom['r1'].loadingOlder).toBe(false);

      // Case 2: roomSwitchSeq bumps mid-flight even while activeRoomId stays 'r1'
      seedRoom();
      const d2 = createDeferred<ReturnType<typeof okJson>>();
      vi.stubGlobal('fetch', vi.fn().mockReturnValue(d2.promise));

      const pSeq = useChatStore.getState().loadOlderMessages('r1');
      useChatStore.setState((s) => ({ roomSwitchSeq: s.roomSwitchSeq + 1 }));
      d2.resolve(okJson({ messages: [makeMsg(8)], hasMore: false, nextCursor: null }));
      await pSeq;

      expect(useChatStore.getState().messagesByRoom['r1'].items.map((m) => m.id)).toEqual([m10.id]);
      expect(useChatStore.getState().messagesByRoom['r1'].loadingOlder).toBe(false);

      // Case 3: reset() mid-flight does not resurrect slice
      seedRoom();
      const d3 = createDeferred<ReturnType<typeof okJson>>();
      vi.stubGlobal('fetch', vi.fn().mockReturnValue(d3.promise));

      const pReset = useChatStore.getState().loadOlderMessages('r1');
      useChatStore.getState().reset();
      d3.resolve(okJson({ messages: [makeMsg(7)], hasMore: false, nextCursor: null }));
      await pReset;

      expect(useChatStore.getState().messagesByRoom).toEqual({});
    });

    it('resets loadingOlder to false on fetch failure without wiping rendered messages or setting slice.error', async () => {
      const m10 = makeMsg(10);
      useChatStore.setState({
        messagesByRoom: {
          r1: {
            items: [toSent(m10)],
            oldestCursor: m10.cursor,
            newestCursor: m10.cursor,
            hasMoreOlder: true,
            loadingInitial: false,
            loadingOlder: false,
            error: null,
            initialized: true,
          },
        },
      });

      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Network failure')));

      await useChatStore.getState().loadOlderMessages('r1');

      const slice = useChatStore.getState().messagesByRoom['r1'];
      expect(slice.loadingOlder).toBe(false);
      expect(slice.items.map((m) => m.id)).toEqual([m10.id]);
      expect(slice.error).toBeNull();
    });
  });

  describe('syncMissedMessages', () => {
    it('fetches with afterCursor from persisted items only (limit=100), merges in order without disturbing older history, and deduplicates optimistic bubbles', async () => {
      const m1 = makeMsg(1);
      const m2 = makeMsg(2);
      const m3 = makeMsg(3, 'r1', 'cid-opt-arrived', 'Arrived via backfill');
      const m4 = makeMsg(4);

      const optimisticArrived: ClientMessage = {
        id: 'temp_cid-opt-arrived',
        roomId: 'r1',
        clientMessageId: 'cid-opt-arrived',
        sender: { id: ALEX.id, username: ALEX.username, avatarColor: ALEX.avatarColor },
        content: 'Arrived via backfill',
        createdAt: '2026-12-10T10:00:02.500Z',
        cursor: '',
        status: 'sending',
      };

      const localFailed: ClientMessage = {
        id: 'temp_cid-still-failed',
        roomId: 'r1',
        clientMessageId: 'cid-still-failed',
        sender: { id: ALEX.id, username: ALEX.username, avatarColor: ALEX.avatarColor },
        content: 'Still offline',
        createdAt: '2026-12-10T10:00:02.800Z',
        cursor: '',
        status: 'failed',
        errorMessage: 'Offline — click Retry once reconnected',
      };

      useChatStore.setState({
        messagesByRoom: {
          r1: {
            items: [toSent(m1), toSent(m2), optimisticArrived, localFailed],
            oldestCursor: m1.cursor,
            newestCursor: m2.cursor,
            hasMoreOlder: false,
            loadingInitial: false,
            loadingOlder: false,
            error: null,
            initialized: true,
          },
        },
      });

      const fetchMock = vi.fn().mockResolvedValue(
        okJson({
          messages: [m3, m4],
          hasMore: false,
          nextCursor: null,
        })
      );
      vi.stubGlobal('fetch', fetchMock);

      await useChatStore.getState().syncMissedMessages('r1');

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const parsed = new URL(fetchMock.mock.calls[0][0] as string);
      expect(parsed.pathname).toBe('/api/rooms/r1/messages');
      expect(parsed.searchParams.get('limit')).toBe('100');
      expect(parsed.searchParams.get('afterCursor')).toBe(m2.cursor);

      const slice = useChatStore.getState().messagesByRoom['r1'];
      expect(slice.items.map((m) => m.id)).toEqual([m1.id, m2.id, m3.id, m4.id, localFailed.id]);
      expect(slice.items.filter((m) => m.clientMessageId === 'cid-opt-arrived')).toHaveLength(1);
      expect(slice.items.find((m) => m.clientMessageId === 'cid-opt-arrived')?.status).toBe('sent');
      expect(slice.oldestCursor).toBe(m1.cursor);
      expect(slice.newestCursor).toBe(m4.cursor);
      expect(slice.hasMoreOlder).toBe(false);
    });

    it('resets persisted items via fresh limit=30 when >100 missed (hasMore: true) while preserving local failed & sending bubbles and deduping arrived ones', async () => {
      const oldM1 = makeMsg(1);
      const oldM2 = makeMsg(2);
      const fresh30 = Array.from({ length: 30 }, (_, i) =>
        makeMsg(150 + i, 'r1', i === 29 ? 'cid-arrived-in-fresh' : `cid-${150 + i}`)
      );

      const failedBubble: ClientMessage = {
        id: 'temp_cid-fail',
        roomId: 'r1',
        clientMessageId: 'cid-fail',
        sender: { id: ALEX.id, username: ALEX.username, avatarColor: ALEX.avatarColor },
        content: 'Failed message',
        createdAt: '2026-12-10T10:01:00.000Z',
        cursor: '',
        status: 'failed',
        errorMessage: 'Offline — click Retry once reconnected',
      };
      const sendingBubble: ClientMessage = {
        id: 'temp_cid-send',
        roomId: 'r1',
        clientMessageId: 'cid-send',
        sender: { id: ALEX.id, username: ALEX.username, avatarColor: ALEX.avatarColor },
        content: 'Sending message',
        createdAt: '2026-12-10T10:01:05.000Z',
        cursor: '',
        status: 'sending',
      };
      const arrivedBubble: ClientMessage = {
        id: 'temp_cid-arrived-in-fresh',
        roomId: 'r1',
        clientMessageId: 'cid-arrived-in-fresh',
        sender: { id: ALEX.id, username: ALEX.username, avatarColor: ALEX.avatarColor },
        content: 'Already persisted in fresh 30',
        createdAt: '2026-12-10T10:01:10.000Z',
        cursor: '',
        status: 'failed',
        errorMessage: 'Timeout',
      };

      useChatStore.setState({
        messagesByRoom: {
          r1: {
            items: [toSent(oldM1), toSent(oldM2), failedBubble, sendingBubble, arrivedBubble],
            oldestCursor: oldM1.cursor,
            newestCursor: oldM2.cursor,
            hasMoreOlder: false,
            loadingInitial: false,
            loadingOlder: false,
            error: null,
            initialized: true,
          },
        },
      });

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          okJson({
            messages: Array.from({ length: 100 }, (_, i) => makeMsg(3 + i)),
            hasMore: true,
            nextCursor: makeMsg(102).cursor,
          })
        )
        .mockResolvedValueOnce(
          okJson({
            messages: fresh30,
            hasMore: true,
            nextCursor: fresh30[0].cursor,
          })
        );
      vi.stubGlobal('fetch', fetchMock);

      await useChatStore.getState().syncMissedMessages('r1');

      expect(fetchMock).toHaveBeenCalledTimes(2);
      const firstUrl = new URL(fetchMock.mock.calls[0][0] as string);
      expect(firstUrl.searchParams.get('afterCursor')).toBe(oldM2.cursor);
      expect(firstUrl.searchParams.get('limit')).toBe('100');

      const secondUrl = new URL(fetchMock.mock.calls[1][0] as string);
      expect(secondUrl.searchParams.get('limit')).toBe('30');
      expect(secondUrl.searchParams.get('afterCursor')).toBeNull();
      expect(secondUrl.searchParams.get('beforeCursor')).toBeNull();

      const slice = useChatStore.getState().messagesByRoom['r1'];
      // Old M1/M2 were dropped; fresh 30 + failedBubble + sendingBubble remain; arrivedBubble deduped
      expect(slice.items.some((m) => m.id === oldM1.id)).toBe(false);
      expect(slice.items.some((m) => m.id === oldM2.id)).toBe(false);
      expect(slice.items).toHaveLength(32);
      expect(
        slice.items.some((m) => m.clientMessageId === 'cid-fail' && m.status === 'failed')
      ).toBe(true);
      expect(
        slice.items.some((m) => m.clientMessageId === 'cid-send' && m.status === 'sending')
      ).toBe(true);
      expect(slice.items.filter((m) => m.clientMessageId === 'cid-arrived-in-fresh')).toHaveLength(
        1
      );
      expect(
        slice.items.find((m) => m.clientMessageId === 'cid-arrived-in-fresh')?.status
      ).toBe('sent');
      expect(slice.oldestCursor).toBe(fresh30[0].cursor);
      expect(slice.newestCursor).toBe(fresh30[29].cursor);
      expect(slice.hasMoreOlder).toBe(true);
    });

    it('falls back directly to fresh limit=30 when newestCursor is null while preserving local failed/sending bubbles', async () => {
      const freshMsg = makeMsg(1);
      const failedBubble: ClientMessage = {
        id: 'temp_cid-fail-empty',
        roomId: 'r1',
        clientMessageId: 'cid-fail-empty',
        sender: { id: ALEX.id, username: ALEX.username, avatarColor: ALEX.avatarColor },
        content: 'Failed in empty room',
        createdAt: '2026-12-10T10:00:05.000Z',
        cursor: '',
        status: 'failed',
        errorMessage: 'Offline — click Retry once reconnected',
      };

      useChatStore.setState({
        messagesByRoom: {
          r1: {
            items: [failedBubble],
            oldestCursor: null,
            newestCursor: null,
            hasMoreOlder: false,
            loadingInitial: false,
            loadingOlder: false,
            error: null,
            initialized: true,
          },
        },
      });

      const fetchMock = vi.fn().mockResolvedValue(
        okJson({
          messages: [freshMsg],
          hasMore: false,
          nextCursor: null,
        })
      );
      vi.stubGlobal('fetch', fetchMock);

      await useChatStore.getState().syncMissedMessages('r1');

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const url = new URL(fetchMock.mock.calls[0][0] as string);
      expect(url.searchParams.get('limit')).toBe('30');
      expect(url.searchParams.get('afterCursor')).toBeNull();

      const slice = useChatStore.getState().messagesByRoom['r1'];
      expect(slice.items.map((m) => m.id)).toEqual([freshMsg.id, failedBubble.id]);
      expect(slice.oldestCursor).toBe(freshMsg.cursor);
      expect(slice.newestCursor).toBe(freshMsg.cursor);
    });

    it('discards stale responses on both afterCursor and fallback limit=30 stages when roomSwitchSeq, activeRoomId, or reset changes mid-flight', async () => {
      const m1 = makeMsg(1);
      const seedState = () => {
        useChatStore.setState({
          rooms: [makeRoom('r1', 'general'), makeRoom('r2', 'random')],
          activeRoomId: 'r1',
          messagesByRoom: {
            r1: {
              items: [toSent(m1)],
              oldestCursor: m1.cursor,
              newestCursor: m1.cursor,
              hasMoreOlder: false,
              loadingInitial: false,
              loadingOlder: false,
              error: null,
              initialized: true,
            },
            r2: {
              items: [],
              oldestCursor: null,
              newestCursor: null,
              hasMoreOlder: false,
              loadingInitial: false,
              loadingOlder: false,
              error: null,
              initialized: true,
            },
          },
        });
      };

      // Stage 1 stale (afterCursor): switch to r2 mid-flight
      seedState();
      const dAfter = createDeferred<ReturnType<typeof okJson>>();
      const fetchMock1 = vi.fn().mockReturnValue(dAfter.promise);
      vi.stubGlobal('fetch', fetchMock1);

      const p1 = useChatStore.getState().syncMissedMessages('r1');
      await useChatStore.getState().switchRoom('r2');
      dAfter.resolve(okJson({ messages: [makeMsg(2)], hasMore: true, nextCursor: makeMsg(2).cursor }));
      await p1;

      expect(fetchMock1).toHaveBeenCalledTimes(1); // Did NOT proceed to fallback stage
      expect(useChatStore.getState().messagesByRoom['r1'].items.map((m) => m.id)).toEqual([m1.id]);

      // Stage 2 stale (fallback limit=30): roomSwitchSeq bumps mid-flight
      seedState();
      const dFresh = createDeferred<ReturnType<typeof okJson>>();
      const fetchMock2 = vi
        .fn()
        .mockResolvedValueOnce(
          okJson({ messages: [makeMsg(2)], hasMore: true, nextCursor: makeMsg(2).cursor })
        )
        .mockReturnValueOnce(dFresh.promise);
      vi.stubGlobal('fetch', fetchMock2);

      const p2 = useChatStore.getState().syncMissedMessages('r1');
      await Promise.resolve();
      await Promise.resolve();
      useChatStore.setState((s) => ({ roomSwitchSeq: s.roomSwitchSeq + 1 }));
      dFresh.resolve(okJson({ messages: [makeMsg(50)], hasMore: true, nextCursor: makeMsg(50).cursor }));
      await p2;

      expect(useChatStore.getState().messagesByRoom['r1'].items.map((m) => m.id)).toEqual([m1.id]);

      // Reset during fallback stage
      seedState();
      const dReset = createDeferred<ReturnType<typeof okJson>>();
      const fetchMock3 = vi
        .fn()
        .mockResolvedValueOnce(
          okJson({ messages: [makeMsg(2)], hasMore: true, nextCursor: makeMsg(2).cursor })
        )
        .mockReturnValueOnce(dReset.promise);
      vi.stubGlobal('fetch', fetchMock3);

      const p3 = useChatStore.getState().syncMissedMessages('r1');
      await Promise.resolve();
      await Promise.resolve();
      useChatStore.getState().reset();
      dReset.resolve(okJson({ messages: [makeMsg(60)], hasMore: false, nextCursor: null }));
      await p3;

      expect(useChatStore.getState().messagesByRoom).toEqual({});
    });
  });
});
