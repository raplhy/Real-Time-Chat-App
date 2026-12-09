import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MessageDTO, MessageSendAck, RoomDTO, UserDTO } from '../types/contracts';

const mockSocketService = vi.hoisted(() => ({
  connect: vi.fn(),
  disconnect: vi.fn(),
  isConnected: vi.fn<() => boolean>(() => true),
  joinRoom: vi.fn(),
  leaveRoom: vi.fn(),
  sendMessage: vi.fn<
    (
      payload: { roomId: string; content: string; clientMessageId: string },
      onAck: (res: MessageSendAck) => void
    ) => void
  >(),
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
  id: string,
  roomId: string,
  createdAt: string,
  clientMessageId = `cid-${id}`,
  content = `msg ${id}`
): MessageDTO => ({
  id,
  roomId,
  clientMessageId,
  sender: { id: ALEX.id, username: ALEX.username, avatarColor: ALEX.avatarColor },
  content,
  createdAt,
  cursor: `${createdAt}|${id}`,
});

describe('Task 8: useChatStore optimistic messaging, retry, sorting & cap', () => {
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
      messagesByRoom: {
        r1: {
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
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('short-circuits offline sends directly to failed without calling socketService.sendMessage', () => {
    mockSocketService.isConnected.mockReturnValue(false);

    useChatStore.getState().sendMessage('Offline hello');

    expect(mockSocketService.sendMessage).not.toHaveBeenCalled();
    const slice = useChatStore.getState().messagesByRoom['r1'];
    expect(slice.items).toHaveLength(1);
    const item = slice.items[0];
    expect(item.id).toBe(`temp_${item.clientMessageId}`);
    expect(item.cursor).toBe('');
    expect(item.status).toBe('failed');
    expect(item.errorMessage).toBe('Offline — click Retry once reconnected');
    expect(slice.oldestCursor).toBeNull();
    expect(slice.newestCursor).toBeNull();
  });

  it('reconciles optimistic send cleanly without duplicates when ack arrives before message:new', () => {
    let capturedAck: ((res: MessageSendAck) => void) | undefined;
    let capturedCid = '';
    mockSocketService.sendMessage.mockImplementation((payload, onAck) => {
      capturedCid = payload.clientMessageId;
      capturedAck = onAck;
    });

    useChatStore.getState().sendMessage('Hello online');

    const sendingSlice = useChatStore.getState().messagesByRoom['r1'];
    expect(sendingSlice.items).toHaveLength(1);
    expect(sendingSlice.items[0]).toMatchObject({
      id: `temp_${capturedCid}`,
      clientMessageId: capturedCid,
      content: 'Hello online',
      cursor: '',
      status: 'sending',
    });

    const canonical = makeMsg('m-100', 'r1', '2026-12-09T10:00:00.000Z', capturedCid, 'Hello online');
    capturedAck?.({ ok: true, message: canonical });

    let slice = useChatStore.getState().messagesByRoom['r1'];
    expect(slice.items).toHaveLength(1);
    expect(slice.items[0]).toMatchObject({ id: 'm-100', status: 'sent', cursor: canonical.cursor });

    useChatStore.getState().receiveMessage(canonical);
    slice = useChatStore.getState().messagesByRoom['r1'];
    expect(slice.items).toHaveLength(1);
    expect(slice.items[0].id).toBe('m-100');
  });

  it('reconciles optimistic send cleanly without duplicates when message:new arrives before ack', () => {
    let capturedAck: ((res: MessageSendAck) => void) | undefined;
    let capturedCid = '';
    mockSocketService.sendMessage.mockImplementation((payload, onAck) => {
      capturedCid = payload.clientMessageId;
      capturedAck = onAck;
    });

    useChatStore.getState().sendMessage('Race test');

    const canonical = makeMsg('m-101', 'r1', '2026-12-09T10:01:00.000Z', capturedCid, 'Race test');
    useChatStore.getState().receiveMessage(canonical);

    let slice = useChatStore.getState().messagesByRoom['r1'];
    expect(slice.items).toHaveLength(1);
    expect(slice.items[0]).toMatchObject({ id: 'm-101', status: 'sent' });

    capturedAck?.({ ok: true, message: canonical });
    slice = useChatStore.getState().messagesByRoom['r1'];
    expect(slice.items).toHaveLength(1);
    expect(slice.items[0].id).toBe('m-101');
  });

  it('marks message failed on ack error or TIMEOUT and ignores stale acks after dismiss or reset', () => {
    let ack1: ((res: MessageSendAck) => void) | undefined;
    mockSocketService.sendMessage.mockImplementationOnce((_payload, onAck) => {
      ack1 = onAck;
    });

    useChatStore.getState().sendMessage('Will timeout');
    const cid1 = useChatStore.getState().messagesByRoom['r1'].items[0].clientMessageId;

    ack1?.({ ok: false, error: { code: 'TIMEOUT', message: 'Message timed out — click Retry' } });
    expect(useChatStore.getState().messagesByRoom['r1'].items[0]).toMatchObject({
      status: 'failed',
      errorMessage: 'Message timed out — click Retry',
    });

    // Dismiss then deliver a stale ack — should be ignored
    let ack2: ((res: MessageSendAck) => void) | undefined;
    mockSocketService.sendMessage.mockImplementationOnce((_payload, onAck) => {
      ack2 = onAck;
    });
    useChatStore.getState().sendMessage('Dismissed before ack');
    const cid2 = useChatStore.getState().messagesByRoom['r1'].items[1].clientMessageId;
    useChatStore.getState().dismissFailedMessage('r1', cid1);
    expect(useChatStore.getState().messagesByRoom['r1'].items.map((m) => m.clientMessageId)).toEqual([
      cid2,
    ]);

    // Dismissing cid2 (even if failed) then receiving stale ack does not resurrect it
    ack2?.({ ok: false, error: { code: 'RATE_LIMITED', message: 'Slow down' } });
    useChatStore.getState().dismissFailedMessage('r1', cid2);
    expect(useChatStore.getState().messagesByRoom['r1'].items).toHaveLength(0);
    ack2?.({
      ok: true,
      message: makeMsg('m-stale', 'r1', '2026-12-09T10:02:00.000Z', cid2, 'Dismissed before ack'),
    });
    expect(useChatStore.getState().messagesByRoom['r1'].items).toHaveLength(0);

    // Reset while in flight ignores stale ack
    let ack3: ((res: MessageSendAck) => void) | undefined;
    mockSocketService.sendMessage.mockImplementationOnce((_payload, onAck) => {
      ack3 = onAck;
    });
    useChatStore.getState().sendMessage('In flight during reset');
    const cid3 = useChatStore.getState().messagesByRoom['r1'].items[0].clientMessageId;
    useChatStore.getState().reset();
    ack3?.({
      ok: true,
      message: makeMsg('m-after-reset', 'r1', '2026-12-09T10:03:00.000Z', cid3, 'In flight during reset'),
    });
    expect(useChatStore.getState().messagesByRoom).toEqual({});
  });

  it('handles receiveMessage safely when the target room bucket is not yet initialized', () => {
    const incoming = makeMsg('m-r2', 'r2', '2026-12-09T10:05:00.000Z');
    useChatStore.getState().receiveMessage(incoming);

    const bucket = useChatStore.getState().messagesByRoom['r2'];
    expect(bucket).toBeDefined();
    expect(bucket.initialized).toBe(false);
    expect(bucket.items).toHaveLength(1);
    expect(bucket.items[0]).toMatchObject({ id: 'm-r2', status: 'sent' });
    expect(bucket.oldestCursor).toBe(incoming.cursor);
    expect(bucket.newestCursor).toBe(incoming.cursor);
  });

  it('retryMessage reuses the exact original clientMessageId and respects offline guard', () => {
    mockSocketService.isConnected.mockReturnValue(false);
    useChatStore.getState().sendMessage('Retry me');
    const originalCid = useChatStore.getState().messagesByRoom['r1'].items[0].clientMessageId;

    // Retry while still offline does not emit
    useChatStore.getState().retryMessage('r1', originalCid);
    expect(mockSocketService.sendMessage).not.toHaveBeenCalled();
    expect(useChatStore.getState().messagesByRoom['r1'].items[0]).toMatchObject({
      clientMessageId: originalCid,
      status: 'failed',
      errorMessage: 'Offline — click Retry once reconnected',
    });

    // Come back online and retry
    mockSocketService.isConnected.mockReturnValue(true);
    let capturedAck: ((res: MessageSendAck) => void) | undefined;
    mockSocketService.sendMessage.mockImplementationOnce((_payload, onAck) => {
      capturedAck = onAck;
    });

    useChatStore.getState().retryMessage('r1', originalCid);
    expect(mockSocketService.sendMessage).toHaveBeenCalledTimes(1);
    expect(mockSocketService.sendMessage).toHaveBeenCalledWith(
      { roomId: 'r1', content: 'Retry me', clientMessageId: originalCid },
      expect.any(Function)
    );
    expect(useChatStore.getState().messagesByRoom['r1'].items[0]).toMatchObject({
      clientMessageId: originalCid,
      status: 'sending',
    });

    const canonical = makeMsg('m-retried', 'r1', '2026-12-09T10:06:00.000Z', originalCid, 'Retry me');
    capturedAck?.({ ok: true, message: canonical });
    expect(useChatStore.getState().messagesByRoom['r1'].items).toHaveLength(1);
    expect(useChatStore.getState().messagesByRoom['r1'].items[0]).toMatchObject({
      id: 'm-retried',
      clientMessageId: originalCid,
      status: 'sent',
    });
  });

  it('sorts late-retried canonical messages ascending by (createdAt, id), anchors local items after persisted, and derives cursors from sent items only', () => {
    const m1 = makeMsg('m1', 'r1', '2026-12-09T10:00:00.000Z');
    useChatStore.getState().receiveMessage(m1);

    // Offline failed message
    mockSocketService.isConnected.mockReturnValue(false);
    useChatStore.getState().sendMessage('Earlier failed msg');
    const failedCid = useChatStore.getState().messagesByRoom['r1'].items[1].clientMessageId;

    // Newer persisted messages arrive (including same-ms tie-break)
    const m3b = makeMsg('m3b', 'r1', '2026-12-09T10:00:05.000Z');
    const m3a = makeMsg('m3a', 'r1', '2026-12-09T10:00:05.000Z');
    useChatStore.getState().receiveMessage(m3b);
    useChatStore.getState().receiveMessage(m3a);

    // Another local sending message remains pending
    mockSocketService.isConnected.mockReturnValue(true);
    mockSocketService.sendMessage.mockImplementationOnce(() => {});
    useChatStore.getState().sendMessage('Still sending');
    const pendingCid = useChatStore.getState().messagesByRoom['r1'].items.find(
      (m) => m.content === 'Still sending'
    )!.clientMessageId;

    // Retry failedCid; server resolves with timestamp between m1 and m3a
    let retryAck: ((res: MessageSendAck) => void) | undefined;
    mockSocketService.sendMessage.mockImplementationOnce((_payload, onAck) => {
      retryAck = onAck;
    });
    useChatStore.getState().retryMessage('r1', failedCid);
    const m2 = makeMsg('m2', 'r1', '2026-12-09T10:00:02.000Z', failedCid, 'Earlier failed msg');
    retryAck?.({ ok: true, message: m2 });

    const slice = useChatStore.getState().messagesByRoom['r1'];
    expect(slice.items.map((m) => m.id)).toEqual(['m1', 'm2', 'm3a', 'm3b', `temp_${pendingCid}`]);
    expect(slice.oldestCursor).toBe(m1.cursor);
    expect(slice.newestCursor).toBe(m3b.cursor);
  });

  it('caps persisted messages per room at 300, sets hasMoreOlder to true, and updates cursors', () => {
    const baseMs = Date.parse('2026-12-09T10:00:00.000Z');
    for (let i = 0; i < 305; i += 1) {
      const iso = new Date(baseMs + i * 1000).toISOString();
      const id = `m-${String(i).padStart(4, '0')}`;
      useChatStore.getState().receiveMessage(makeMsg(id, 'r1', iso));
    }

    const slice = useChatStore.getState().messagesByRoom['r1'];
    expect(slice.items).toHaveLength(300);
    expect(slice.items[0].id).toBe('m-0005');
    expect(slice.items[299].id).toBe('m-0304');
    expect(slice.hasMoreOlder).toBe(true);
    expect(slice.oldestCursor).toBe(slice.items[0].cursor);
    expect(slice.newestCursor).toBe(slice.items[299].cursor);
  });

  it('switchRoom emits socketService.joinRoom when connected', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ messages: [], hasMore: false, nextCursor: null }),
      })
    );

    mockSocketService.isConnected.mockReturnValue(true);
    await useChatStore.getState().switchRoom('r2');
    expect(mockSocketService.joinRoom).toHaveBeenCalledWith('r2');

    mockSocketService.joinRoom.mockClear();
    mockSocketService.isConnected.mockReturnValue(false);
    await useChatStore.getState().switchRoom('r1');
    expect(mockSocketService.joinRoom).not.toHaveBeenCalled();
  });
});
