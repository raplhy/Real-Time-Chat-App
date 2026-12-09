import { create } from 'zustand';
import { ApiError, TOKEN_STORAGE_KEY, apiFetch } from '../lib/api';
import { socketService } from '../lib/socketService';
import type { UserDTO } from '../types/contracts';
import { useChatStore } from './useChatStore';
import { useSocketStore } from './useSocketStore';

export { TOKEN_STORAGE_KEY };

export type AuthStatus = 'idle' | 'hydrating' | 'authenticated' | 'unauthenticated';

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput {
  username: string;
  email: string;
  password: string;
}

export type DemoAccount = 'alex' | 'maya';

interface AuthResponse {
  token: string;
  user: UserDTO;
}

interface MeResponse {
  user: UserDTO;
}

export interface AuthState {
  user: UserDTO | null;
  token: string | null;
  status: AuthStatus;
  authBanner: string | null;
  hydrate: () => Promise<void>;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  demoLogin: (account: DemoAccount) => Promise<void>;
  logout: (banner?: string) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: null,
  status: 'idle',
  authBanner: null,

  hydrate: async () => {
    const storedToken = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (!storedToken) {
      set({ user: null, token: null, status: 'unauthenticated' });
      return;
    }

    set({ token: storedToken, status: 'hydrating' });

    try {
      const data = await apiFetch<MeResponse>('/api/auth/me');
      set({
        user: data.user,
        token: storedToken,
        status: 'authenticated',
        authBanner: null,
      });
    } catch (err) {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      if (err instanceof ApiError && err.status === 401) {
        set({
          user: null,
          token: null,
          status: 'unauthenticated',
          authBanner: 'Session expired. Please sign in again.',
        });
        return;
      }

      set({
        user: null,
        token: null,
        status: 'unauthenticated',
        authBanner: 'Unable to verify session. Please sign in again.',
      });
    }
  },

  login: async (input) => {
    const data = await apiFetch<AuthResponse>('/api/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify(input),
    });
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, data.token);
    set({
      user: data.user,
      token: data.token,
      status: 'authenticated',
      authBanner: null,
    });
  },

  register: async (input) => {
    const data = await apiFetch<AuthResponse>('/api/auth/register', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify(input),
    });
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, data.token);
    set({
      user: data.user,
      token: data.token,
      status: 'authenticated',
      authBanner: null,
    });
  },

  demoLogin: async (account) => {
    const data = await apiFetch<AuthResponse>('/api/auth/demo', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ account }),
    });
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, data.token);
    set({
      user: data.user,
      token: data.token,
      status: 'authenticated',
      authBanner: null,
    });
  },

  logout: (banner) => {
    const activeRoomId = useChatStore.getState().activeRoomId;
    if (activeRoomId && socketService.isConnected()) {
      socketService.leaveRoom(activeRoomId);
    }
    socketService.disconnect();
    useSocketStore.getState().reset();
    useChatStore.getState().reset();
    window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    set({
      user: null,
      token: null,
      status: 'unauthenticated',
      authBanner: banner ?? null,
    });
  },
}));
