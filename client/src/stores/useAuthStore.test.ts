import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, subscribeColdStart } from '../lib/api';
import { TOKEN_STORAGE_KEY, useAuthStore } from './useAuthStore';

const ALEX_USER = {
  id: '675300000000000000000001',
  username: 'Alex',
  email: 'alex@demo.pulsechat.dev',
  avatarColor: '#0D9488' as const,
  isDemo: true,
};

const MAYA_USER = {
  id: '675300000000000000000002',
  username: 'Maya',
  email: 'maya@demo.pulsechat.dev',
  avatarColor: '#2563EB' as const,
  isDemo: true,
};

const JANE_USER = {
  id: '675301a29b4c5d6e7f890123',
  username: 'Jane_Dev',
  email: 'jane@example.com',
  avatarColor: '#7C3AED' as const,
  isDemo: false,
};

function clearCookies(): void {
  if (!document.cookie) return;
  for (const cookie of document.cookie.split(';')) {
    const eqPos = cookie.indexOf('=');
    const name = (eqPos > -1 ? cookie.slice(0, eqPos) : cookie).trim();
    if (name) {
      document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/`;
    }
  }
}

describe('Task 3: useAuthStore sessionStorage isolation & API cold-start', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    clearCookies();
    useAuthStore.setState({ user: null, token: null, status: 'idle', authBanner: null });
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    clearCookies();
    useAuthStore.setState({ user: null, token: null, status: 'idle', authBanner: null });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('demoLogin("alex") and demoLogin("maya") store JWT exclusively in sessionStorage (never localStorage or cookies)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ token: 'jwt-alex', user: ALEX_USER }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ token: 'jwt-maya', user: MAYA_USER }),
      });
    vi.stubGlobal('fetch', fetchMock);

    await useAuthStore.getState().demoLogin('alex');
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBe('jwt-alex');
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(document.cookie).toBe('');
    expect(useAuthStore.getState()).toMatchObject({
      user: ALEX_USER,
      token: 'jwt-alex',
      status: 'authenticated',
      authBanner: null,
    });

    await useAuthStore.getState().demoLogin('maya');
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBe('jwt-maya');
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(document.cookie).toBe('');
    expect(useAuthStore.getState()).toMatchObject({
      user: MAYA_USER,
      token: 'jwt-maya',
      status: 'authenticated',
    });
  });

  it('login stores JWT exclusively in sessionStorage and updates authenticated state', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ token: 'jwt-login', user: JANE_USER }),
      })
    );

    await useAuthStore.getState().login({ email: 'jane@example.com', password: 'Password123' });

    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBe('jwt-login');
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(document.cookie).toBe('');
    expect(useAuthStore.getState()).toMatchObject({
      user: JANE_USER,
      token: 'jwt-login',
      status: 'authenticated',
      authBanner: null,
    });
  });

  it('register stores JWT exclusively in sessionStorage and updates authenticated state', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({ token: 'jwt-register', user: JANE_USER }),
      })
    );

    await useAuthStore.getState().register({
      username: 'Jane_Dev',
      email: 'jane@example.com',
      password: 'Password123',
    });

    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBe('jwt-register');
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(document.cookie).toBe('');
    expect(useAuthStore.getState()).toMatchObject({
      user: JANE_USER,
      token: 'jwt-register',
      status: 'authenticated',
      authBanner: null,
    });
  });

  it('hydrate restores user, token, and authenticated status on 200 GET /api/auth/me with Bearer header', async () => {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, 'valid-jwt');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ user: ALEX_USER }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await useAuthStore.getState().hydrate();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/auth\/me$/);
    const headers = new Headers(init.headers);
    expect(headers.get('Authorization')).toBe('Bearer valid-jwt');
    expect(useAuthStore.getState()).toMatchObject({
      user: ALEX_USER,
      token: 'valid-jwt',
      status: 'authenticated',
      authBanner: null,
    });
  });

  it('hydrate clears sessionStorage and sets expiry banner on 401', async () => {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, 'expired-jwt');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { code: 'AUTH_EXPIRED', message: 'Expired' } }),
      })
    );

    await useAuthStore.getState().hydrate();

    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().token).toBeNull();
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(useAuthStore.getState().authBanner).toContain('Session expired');
  });

  it('hydrate with no token transitions to unauthenticated without calling fetch', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await useAuthStore.getState().hydrate();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(useAuthStore.getState()).toMatchObject({
      user: null,
      token: null,
      status: 'unauthenticated',
    });
  });

  it('logout clears sessionStorage and resets auth state', () => {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, 'active-jwt');
    useAuthStore.setState({
      user: ALEX_USER,
      token: 'active-jwt',
      status: 'authenticated',
      authBanner: null,
    });

    useAuthStore.getState().logout();

    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(useAuthStore.getState()).toMatchObject({
      user: null,
      token: null,
      status: 'unauthenticated',
    });
  });

  describe('cold-start subscriber (subscribeColdStart + apiFetch)', () => {
    it('triggers true after >3000ms on /api/auth/* and /api/rooms* requests and clears to false on settle', async () => {
      vi.useFakeTimers();
      const events: boolean[] = [];
      const unsubscribe = subscribeColdStart((active) => events.push(active));

      let resolveAuth!: (value: unknown) => void;
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(
          () =>
            new Promise((resolve) => {
              resolveAuth = resolve;
            })
        )
      );

      const authPromise = apiFetch('/api/auth/me', { skipAuth: true });
      await vi.advanceTimersByTimeAsync(2999);
      expect(events).toEqual([]);

      await vi.advanceTimersByTimeAsync(1);
      expect(events).toEqual([true]);

      resolveAuth({ ok: true, status: 200, json: async () => ({ user: ALEX_USER }) });
      await authPromise;
      expect(events).toEqual([true, false]);

      // Verify /api/rooms* also triggers cold-start
      let resolveRooms!: (value: unknown) => void;
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(
          () =>
            new Promise((resolve) => {
              resolveRooms = resolve;
            })
        )
      );

      const roomsPromise = apiFetch('/api/rooms', { skipAuth: true });
      await vi.advanceTimersByTimeAsync(3000);
      expect(events).toEqual([true, false, true]);

      resolveRooms({ ok: true, status: 200, json: async () => ({ rooms: [] }) });
      await roomsPromise;
      expect(events).toEqual([true, false, true, false]);

      unsubscribe();
    });

    it('does not trigger cold-start if request settles in < 3000ms', async () => {
      vi.useFakeTimers();
      const events: boolean[] = [];
      const unsubscribe = subscribeColdStart((active) => events.push(active));

      let resolveReq!: (value: unknown) => void;
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(
          () =>
            new Promise((resolve) => {
              resolveReq = resolve;
            })
        )
      );

      const p = apiFetch('/api/auth/login', { method: 'POST', skipAuth: true });
      await vi.advanceTimersByTimeAsync(1500);
      resolveReq({ ok: true, status: 200, json: async () => ({ token: 't', user: ALEX_USER }) });
      await p;
      await vi.advanceTimersByTimeAsync(5000);

      expect(events).toEqual([]);
      unsubscribe();
    });

    it('ignores non-auth/rooms paths and stops notifying after unsubscribe', async () => {
      vi.useFakeTimers();
      const events: boolean[] = [];
      const unsubscribe = subscribeColdStart((active) => events.push(active));

      let resolveHealth!: (value: unknown) => void;
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(
          () =>
            new Promise((resolve) => {
              resolveHealth = resolve;
            })
        )
      );

      const healthPromise = apiFetch('/api/health', { skipAuth: true });
      await vi.advanceTimersByTimeAsync(5000);
      expect(events).toEqual([]);
      resolveHealth({ ok: true, status: 200, json: async () => ({ status: 'ok' }) });
      await healthPromise;

      // Unsubscribe before triggering a slow /api/auth/* request
      unsubscribe();

      let resolveAuth!: (value: unknown) => void;
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(
          () =>
            new Promise((resolve) => {
              resolveAuth = resolve;
            })
        )
      );

      const authPromise = apiFetch('/api/auth/me', { skipAuth: true });
      await vi.advanceTimersByTimeAsync(4000);
      resolveAuth({ ok: true, status: 200, json: async () => ({ user: ALEX_USER }) });
      await authPromise;

      expect(events).toEqual([]);
    });
  });
});
