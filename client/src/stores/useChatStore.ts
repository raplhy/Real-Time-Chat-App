import { create } from 'zustand';
import { ApiError, apiFetch } from '../lib/api';
import type { ClientMessage, MessageDTO, RoomDTO } from '../types/contracts';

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

let activeFetchController: AbortController | null = null;
let resetEpoch = 0;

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

function deriveCursors(items: ClientMessage[]): Pick<RoomMessagesState, 'oldestCursor' | 'newestCursor'> {
  const sent = items.filter((m) => m.status === 'sent');
  return {
    oldestCursor: sent.length > 0 ? sent[0].cursor : null,
    newestCursor: sent.length > 0 ? sent[sent.length - 1].cursor : null,
  };
}

function toSent(message: MessageDTO): ClientMessage {
  return { ...message, status: 'sent' };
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

      if (get().messagesByRoom[roomId]?.initialized) return;

      patchSlice(roomId, { loadingInitial: true, error: null });
      try {
        const data = await apiFetch<MessagesResponse>(`/api/rooms/${encodeURIComponent(roomId)}/messages`, {
          signal: controller.signal,
        });
        if (seq !== get().roomSwitchSeq || get().activeRoomId !== roomId) return;
        const items = data.messages.map(toSent);
        patchSlice(roomId, {
          items,
          ...deriveCursors(items),
          hasMoreOlder: data.hasMore,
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
