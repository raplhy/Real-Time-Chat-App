import { create } from 'zustand';
import { ApiError, apiFetch } from '../lib/api';
import { socketService } from '../lib/socketService';
import type { ClientMessage, MessageDTO, MessageSendAck, RoomDTO } from '../types/contracts';
import { useAuthStore } from './useAuthStore';

export interface RoomMessagesState {
  items: ClientMessage[];
  oldestCursor: string | null;
  newestCursor: string | null;
  hasMoreOlder: boolean;
  loadingInitial: boolean;
  loadingOlder: boolean;
  error: string | null;
  initialized: boolean;
}

export interface CreateRoomInput {
  name: string;
  description?: string;
}

export interface ChatState {
  rooms: RoomDTO[];
  roomsLoading: boolean;
  roomsError: string | null;
  activeRoomId: string | null;
  roomSwitchSeq: number;
  messagesByRoom: Record<string, RoomMessagesState>;
  onlineCountByRoom: Record<string, number>;
  fetchRooms: () => Promise<void>;
  createRoom: (input: CreateRoomInput) => Promise<RoomDTO>;
  switchRoom: (roomId: string) => Promise<void>;
  appendRoom: (room: RoomDTO) => void;
  sendMessage: (content: string) => void;
  retryMessage: (roomId: string, clientMessageId: string) => void;
  dismissFailedMessage: (roomId: string, clientMessageId: string) => void;
  receiveMessage: (message: MessageDTO) => void;
  reconcileAck: (roomId: string, clientMessageId: string, res: MessageSendAck) => void;
  reset: () => void;
}

interface RoomsResponse {
  rooms: RoomDTO[];
}

interface RoomResponse {
  room: RoomDTO;
}

interface MessagesResponse {
  messages: MessageDTO[];
  hasMore: boolean;
  nextCursor: string | null;
}

const MAX_PERSISTED_MESSAGES = 300;
const OFFLINE_ERROR_MESSAGE = 'Offline — click Retry once reconnected';

let activeFetchController: AbortController | null = null;
let resetEpoch = 0;
let fallbackIdCounter = 0;

function generateClientMessageId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  fallbackIdCounter += 1;
  return `cid-${Date.now()}-${fallbackIdCounter}-${Math.random().toString(36).slice(2, 10)}`;
}

function isAbortError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { name?: unknown }).name === 'AbortError';
}

function emptySlice(): RoomMessagesState {
  return {
    items: [],
    oldestCursor: null,
    newestCursor: null,
    hasMoreOlder: false,
    loadingInitial: false,
    loadingOlder: false,
    error: null,
    initialized: false,
  };
}

function toSent(message: MessageDTO): ClientMessage {
  return { ...message, status: 'sent' };
}

function comparePersisted(a: ClientMessage, b: ClientMessage): number {
  const timeDiff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
  if (timeDiff !== 0 && !Number.isNaN(timeDiff)) {
    return timeDiff;
  }
  if (a.createdAt !== b.createdAt) {
    return a.createdAt < b.createdAt ? -1 : 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function mergeMessages(
  existing: ClientMessage[],
  incoming: ClientMessage[],
  prevHasMoreOlder: boolean
): Pick<RoomMessagesState, 'items' | 'oldestCursor' | 'newestCursor' | 'hasMoreOlder'> {
  const persistedById = new Map<string, ClientMessage>();
  const persistedByClientId = new Map<string, string>();

  const addPersisted = (msg: ClientMessage): void => {
    const existingIdForCid = persistedByClientId.get(msg.clientMessageId);
    if (existingIdForCid && existingIdForCid !== msg.id) {
      persistedById.delete(existingIdForCid);
    }
    persistedById.set(msg.id, msg);
    persistedByClientId.set(msg.clientMessageId, msg.id);
  };

  const localByClientId = new Map<string, ClientMessage>();

  for (const msg of existing) {
    if (msg.status === 'sent') {
      addPersisted(msg);
    } else {
      localByClientId.set(msg.clientMessageId, msg);
    }
  }

  for (const msg of incoming) {
    if (msg.status === 'sent') {
      addPersisted(msg);
    } else {
      localByClientId.set(msg.clientMessageId, msg);
    }
  }

  for (const cid of persistedByClientId.keys()) {
    localByClientId.delete(cid);
  }

  let persisted = Array.from(persistedById.values()).sort(comparePersisted);
  let hasMoreOlder = prevHasMoreOlder;
  if (persisted.length > MAX_PERSISTED_MESSAGES) {
    persisted = persisted.slice(persisted.length - MAX_PERSISTED_MESSAGES);
    hasMoreOlder = true;
  }

  const local = Array.from(localByClientId.values());
  const items = [...persisted, ...local];
  return {
    items,
    oldestCursor: persisted.length > 0 ? persisted[0].cursor : null,
    newestCursor: persisted.length > 0 ? persisted[persisted.length - 1].cursor : null,
    hasMoreOlder,
  };
}

export const useChatStore = create<ChatState>((set, get) => {
  const patchSlice = (roomId: string, patch: Partial<RoomMessagesState>): void => {
    set((s) => ({
      messagesByRoom: {
        ...s.messagesByRoom,
        [roomId]: { ...(s.messagesByRoom[roomId] ?? emptySlice()), ...patch },
      },
    }));
  };

  return {
    rooms: [],
    roomsLoading: false,
    roomsError: null,
    activeRoomId: null,
    roomSwitchSeq: 0,
    messagesByRoom: {},
    onlineCountByRoom: {},

    fetchRooms: async () => {
      const epoch = resetEpoch;
      const startSeq = get().roomSwitchSeq;
      set({ roomsLoading: true, roomsError: null });
      try {
        const data = await apiFetch<RoomsResponse>('/api/rooms');
        if (resetEpoch !== epoch) return;
        const onlineCountByRoom: Record<string, number> = {};
        for (const r of data.rooms) onlineCountByRoom[r.id] = r.onlineCount;
        set((s) => ({
          rooms: data.rooms,
          roomsLoading: false,
          onlineCountByRoom: { ...onlineCountByRoom, ...s.onlineCountByRoom },
        }));
        if (get().roomSwitchSeq !== startSeq) return;
        const target = data.rooms.find((r) => r.slug === 'general') ?? data.rooms[0];
        if (target) await get().switchRoom(target.id);
      } catch (err) {
        if (resetEpoch !== epoch || isAbortError(err)) return;
        set({ roomsLoading: false, roomsError: 'Unable to load rooms. Please try again.' });
      }
    },

    createRoom: async (input) => {
      const body: CreateRoomInput = { name: input.name };
      if (input.description) body.description = input.description;
      const data = await apiFetch<RoomResponse>('/api/rooms', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      get().appendRoom(data.room);
      await get().switchRoom(data.room.id);
      return data.room;
    },

    switchRoom: async (roomId) => {
      activeFetchController?.abort();
      const prevId = get().activeRoomId;
      if (prevId && get().messagesByRoom[prevId]?.loadingInitial) {
        patchSlice(prevId, { loadingInitial: false });
      }
      const controller = new AbortController();
      activeFetchController = controller;
      const seq = get().roomSwitchSeq + 1;
      set({ roomSwitchSeq: seq, activeRoomId: roomId });

      if (socketService.isConnected()) {
        socketService.joinRoom(roomId);
      }

      if (get().messagesByRoom[roomId]?.initialized) return;

      patchSlice(roomId, { loadingInitial: true, error: null });
      try {
        const data = await apiFetch<MessagesResponse>(
          `/api/rooms/${encodeURIComponent(roomId)}/messages`,
          {
            signal: controller.signal,
          }
        );
        if (seq !== get().roomSwitchSeq || get().activeRoomId !== roomId) return;
        const existingSlice = get().messagesByRoom[roomId] ?? emptySlice();
        const merged = mergeMessages(
          existingSlice.items,
          data.messages.map(toSent),
          existingSlice.hasMoreOlder || data.hasMore
        );
        patchSlice(roomId, {
          ...merged,
          loadingInitial: false,
          error: null,
          initialized: true,
        });
      } catch (err) {
        if (isAbortError(err)) return;
        if (seq !== get().roomSwitchSeq || get().activeRoomId !== roomId) return;
        const message =
          err instanceof ApiError ? err.message : 'Unable to load messages. Please try again.';
        patchSlice(roomId, { loadingInitial: false, error: message });
      }
    },

    appendRoom: (room) => {
      set((s) =>
        s.rooms.some((r) => r.id === room.id)
          ? s
          : {
              rooms: [...s.rooms, room],
              onlineCountByRoom: { ...s.onlineCountByRoom, [room.id]: room.onlineCount },
            }
      );
    },

    sendMessage: (content) => {
      const roomId = get().activeRoomId;
      const user = useAuthStore.getState().user;
      if (!roomId || !user || content.trim().length === 0) return;

      const clientMessageId = generateClientMessageId();
      const nowIso = new Date().toISOString();
      const connected = socketService.isConnected();

      const optimistic: ClientMessage = {
        id: `temp_${clientMessageId}`,
        roomId,
        clientMessageId,
        sender: {
          id: user.id,
          username: user.username,
          avatarColor: user.avatarColor,
        },
        content,
        createdAt: nowIso,
        cursor: '',
        status: connected ? 'sending' : 'failed',
        ...(connected ? {} : { errorMessage: OFFLINE_ERROR_MESSAGE }),
      };

      const existingSlice = get().messagesByRoom[roomId] ?? emptySlice();
      const merged = mergeMessages(existingSlice.items, [optimistic], existingSlice.hasMoreOlder);
      patchSlice(roomId, merged);

      if (!connected) {
        return;
      }

      const epoch = resetEpoch;
      socketService.sendMessage({ roomId, content, clientMessageId }, (res) => {
        if (resetEpoch !== epoch) return;
        get().reconcileAck(roomId, clientMessageId, res);
      });
    },

    retryMessage: (roomId, clientMessageId) => {
      const slice = get().messagesByRoom[roomId];
      if (!slice) return;
      const target = slice.items.find(
        (m) => m.clientMessageId === clientMessageId && m.status === 'failed'
      );
      if (!target) return;

      const connected = socketService.isConnected();
      const updated: ClientMessage = {
        ...target,
        status: connected ? 'sending' : 'failed',
        errorMessage: connected ? undefined : OFFLINE_ERROR_MESSAGE,
      };

      const merged = mergeMessages(slice.items, [updated], slice.hasMoreOlder);
      patchSlice(roomId, merged);

      if (!connected) {
        return;
      }

      const epoch = resetEpoch;
      socketService.sendMessage(
        { roomId, content: target.content, clientMessageId: target.clientMessageId },
        (res) => {
          if (resetEpoch !== epoch) return;
          get().reconcileAck(roomId, target.clientMessageId, res);
        }
      );
    },

    dismissFailedMessage: (roomId, clientMessageId) => {
      const slice = get().messagesByRoom[roomId];
      if (!slice) return;
      const remaining = slice.items.filter(
        (m) => !(m.clientMessageId === clientMessageId && m.status !== 'sent')
      );
      if (remaining.length === slice.items.length) return;
      const merged = mergeMessages(remaining, [], slice.hasMoreOlder);
      patchSlice(roomId, merged);
    },

    receiveMessage: (message) => {
      const existingSlice = get().messagesByRoom[message.roomId] ?? emptySlice();
      const merged = mergeMessages(
        existingSlice.items,
        [toSent(message)],
        existingSlice.hasMoreOlder
      );
      patchSlice(message.roomId, merged);
    },

    reconcileAck: (roomId, clientMessageId, res) => {
      const slice = get().messagesByRoom[roomId];
      if (!slice) return;

      const matching = slice.items.find((m) => m.clientMessageId === clientMessageId);
      if (!matching) return;

      if (res.ok) {
        const merged = mergeMessages(slice.items, [toSent(res.message)], slice.hasMoreOlder);
        patchSlice(roomId, merged);
        return;
      }

      if (matching.status === 'sent') return;

      const failed: ClientMessage = {
        ...matching,
        status: 'failed',
        errorMessage: res.error.message,
      };
      const merged = mergeMessages(slice.items, [failed], slice.hasMoreOlder);
      patchSlice(roomId, merged);
    },

    reset: () => {
      resetEpoch += 1;
      activeFetchController?.abort();
      activeFetchController = null;
      set((s) => ({
        rooms: [],
        roomsLoading: false,
        roomsError: null,
        activeRoomId: null,
        roomSwitchSeq: s.roomSwitchSeq + 1,
        messagesByRoom: {},
        onlineCountByRoom: {},
      }));
    },
  };
});
