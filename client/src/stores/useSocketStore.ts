import { create } from 'zustand';

export type SocketStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface SocketState {
  status: SocketStatus;
  hasConnectedOnce: boolean;
  lastDisconnectReason: string | null;
  setStatus: (status: SocketStatus, reason?: string | null) => void;
  reset: () => void;
}

export const useSocketStore = create<SocketState>((set) => ({
  status: 'disconnected',
  hasConnectedOnce: false,
  lastDisconnectReason: null,

  setStatus: (status, reason) =>
    set((s) => ({
      status,
      hasConnectedOnce: status === 'connected' ? true : s.hasConnectedOnce,
      lastDisconnectReason: status === 'connected' ? null : (reason ?? null),
    })),

  reset: () =>
    set({
      status: 'disconnected',
      hasConnectedOnce: false,
      lastDisconnectReason: null,
    }),
}));
