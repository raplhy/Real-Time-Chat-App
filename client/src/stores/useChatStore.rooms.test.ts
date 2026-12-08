import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatStore } from './useChatStore';
import type { MessageDTO, RoomDTO } from '../types/contracts';

const room = (id: string, slug: string): RoomDTO => ({
  id,
  name: slug,
  slug,
  description: '',
  isDefault: true,
  onlineCount: 0,
  lastMessageAt: null,
  createdAt: '2026-12-07T00:00:00.000Z',
});

const msg = (id: string, roomId: string): MessageDTO => ({
  id,
  roomId,
  clientMessageId: `c-${id}`,
  sender: { id: 'u1', username: 'Alex', avatarColor: '#0D9488' },
  content: `content ${id}`,
  createdAt: '2026-12-07T01:00:00.000Z',
  cursor: `2026-12-07T01:00:00.000Z|${id}`,
});

const ok = (body: unknown) => ({ ok: true, json: async () => body });
const history = (messages: MessageDTO[]) => ok({ messages, hasMore: false, nextCursor: null });

interface Deferred {
  resolve: (v: unknown) => void;
  reject: (e: unknown) => void;
  signal?: AbortSignal | null;
}

function deferredFetch(rooms: RoomDTO[], pending: Record<string, Deferred>) {
  return vi.fn((url: string, init?: RequestInit) => {
    if (url.endsWith('/api/rooms')) return Promise.resolve(ok({ rooms }));
    const m = /\/api\/rooms\/([^/]+)\/messages/.exec(url);
    if (!m) return Promise.reject(new Error(`unexpected ${url}`));
    return new Promise((resolve, reject) => {
      pending[m[1]] = { resolve, reject, signal: init?.signal };
      init?.signal?.addEventListener('abort', () =>
        reject(new DOMException('Aborted', 'AbortError'))
      );
    });
  });
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('Task 5: useChatStore rooms', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
    vi.restoreAllMocks();
  });

  it('fetchRooms auto-selects slug general even when not first', async () => {
    const pending: Record<string, Deferred> = {};
    vi.stubGlobal('fetch', deferredFetch([room('r2', 'random'), room('r1', 'general')], pending));
    const p = useChatStore.getState().fetchRooms();
    await tick();
    expect(useChatStore.getState().activeRoomId).toBe('r1');
    pending['r1'].resolve(history([]));
    await p;
    expect(useChatStore.getState().roomsLoading).toBe(false);
  });

  it('fetchRooms falls back to rooms[0] when no general exists', async () => {
    const pending: Record<string, Deferred> = {};
    vi.stubGlobal('fetch', deferredFetch([room('r2', 'random'), room('r3', 'eng')], pending));
    const p = useChatStore.getState().fetchRooms();
    await tick();
    expect(useChatStore.getState().activeRoomId).toBe('r2');
    pending['r2'].resolve(history([]));
    await p;
  });

  it('fetchRooms sets a clean roomsError on failure', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    await useChatStore.getState().fetchRooms();
    const s = useChatStore.getState();
    expect(s.roomsLoading).toBe(false);
    expect(s.rooms).toEqual([]);
    expect(s.roomsError).toBe('Unable to load rooms. Please try again.');
  });

  it('discards a stale Room A response after switching to Room B', async () => {
    const pending: Record<string, Deferred> = {};
    vi.stubGlobal('fetch', deferredFetch([room('r1', 'general'), room('r2', 'random')], pending));
    const pRooms = useChatStore.getState().fetchRooms();
    await tick();
    const pB = useChatStore.getState().switchRoom('r2');
    await tick();
    pending['r2'].resolve(history([msg('m-b', 'r2')]));
    await pB;
    pending['r1'].resolve(history([msg('m-a', 'r1')]));
    await pRooms;

    const s = useChatStore.getState();
    expect(s.activeRoomId).toBe('r2');
    expect(s.messagesByRoom['r2'].items.map((m) => m.id)).toEqual(['m-b']);
    expect(s.messagesByRoom['r1']?.initialized).toBeFalsy();
    expect(s.messagesByRoom['r1']?.items ?? []).toEqual([]);
  });

  it('silently ignores AbortError without error state or clearing Room B loading', async () => {
    const pending: Record<string, Deferred> = {};
    vi.stubGlobal('fetch', deferredFetch([room('r1', 'general'), room('r2', 'random')], pending));
    const pRooms = useChatStore.getState().fetchRooms();
    await tick();
    const pB = useChatStore.getState().switchRoom('r2');
    await tick();
    await pRooms;

    const s = useChatStore.getState();
    expect(pending['r1'].signal?.aborted).toBe(true);
    expect(s.messagesByRoom['r1']?.error ?? null).toBeNull();
    expect(s.roomsError).toBeNull();
    expect(s.messagesByRoom['r2'].loadingInitial).toBe(true);
    pending['r2'].resolve(history([]));
    await pB;
    expect(useChatStore.getState().messagesByRoom['r2'].loadingInitial).toBe(false);
  });

  it('reset aborts the in-flight request and bumps roomSwitchSeq', async () => {
    const pending: Record<string, Deferred> = {};
    vi.stubGlobal('fetch', deferredFetch([room('r1', 'general')], pending));
    const p = useChatStore.getState().fetchRooms();
    await tick();
    const seqBefore = useChatStore.getState().roomSwitchSeq;
    useChatStore.getState().reset();
    expect(pending['r1'].signal?.aborted).toBe(true);
    expect(useChatStore.getState().roomSwitchSeq).toBeGreaterThan(seqBefore);
    pending['r1'].resolve(history([msg('late', 'r1')]));
    await p;
    const s = useChatStore.getState();
    expect(s.activeRoomId).toBeNull();
    expect(s.messagesByRoom).toEqual({});
    expect(s.rooms).toEqual([]);
  });

  it('createRoom appends deduped by id and switches to the new room', async () => {
    const created = room('r9', 'design');
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.endsWith('/api/rooms') && init?.method === 'POST') return Promise.resolve(ok({ room: created }));
      return Promise.resolve(history([]));
    });
    vi.stubGlobal('fetch', fetchMock);
    useChatStore.getState().appendRoom(created);
    const result = await useChatStore.getState().createRoom({ name: 'Design' });
    const s = useChatStore.getState();
    expect(result.id).toBe('r9');
    expect(s.rooms.filter((r) => r.id === 'r9')).toHaveLength(1);
    expect(s.activeRoomId).toBe('r9');
  });

  it('derives cursors only from sent items and maps fetched messages to sent', async () => {
    const pending: Record<string, Deferred> = {};
    vi.stubGlobal('fetch', deferredFetch([room('r1', 'general')], pending));
    const p = useChatStore.getState().fetchRooms();
    await tick();
    pending['r1'].resolve(history([msg('m1', 'r1'), msg('m2', 'r1')]));
    await p;
    const slice = useChatStore.getState().messagesByRoom['r1'];
    expect(slice.items.every((m) => m.status === 'sent')).toBe(true);
    expect(slice.oldestCursor).toBe('2026-12-07T01:00:00.000Z|m1');
    expect(slice.newestCursor).toBe('2026-12-07T01:00:00.000Z|m2');
    expect(slice.initialized).toBe(true);
  });

  it('still populates rooms and clears roomsLoading when a switch bumps the seq mid-fetch', async () => {
    const pending: Record<string, Deferred> = {};
    let resolveRooms!: (v: unknown) => void;
    const rooms = [room('r1', 'general'), { ...room('r2', 'random'), onlineCount: 3 }];
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.endsWith('/api/rooms')) return new Promise((r) => { resolveRooms = r; });
      const m = /\/api\/rooms\/([^/]+)\/messages/.exec(url);
      return new Promise((resolve, reject) => {
        pending[m![1]] = { resolve, reject, signal: init?.signal };
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const pRooms = useChatStore.getState().fetchRooms();
    await tick();
    const pSwitch = useChatStore.getState().switchRoom('r2');
    await tick();
    resolveRooms(ok({ rooms }));
    await pRooms;
    const s = useChatStore.getState();
    expect(s.roomsLoading).toBe(false);
    expect(s.rooms.map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(s.onlineCountByRoom['r2']).toBe(3);
    expect(s.activeRoomId).toBe('r2');
    pending['r2'].resolve(history([]));
    await pSwitch;
  });

  it('clears loadingInitial of an aborted room when switching away', async () => {
    const pending: Record<string, Deferred> = {};
    vi.stubGlobal('fetch', deferredFetch([room('r1', 'general'), room('r2', 'random')], pending));
    const pRooms = useChatStore.getState().fetchRooms();
    await tick();
    const pB = useChatStore.getState().switchRoom('r2');
    await tick();
    await pRooms;
    expect(useChatStore.getState().messagesByRoom['r1'].loadingInitial).toBe(false);
    pending['r2'].resolve(history([]));
    await pB;
  });});
