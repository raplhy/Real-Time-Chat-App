import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, fetchRoomMessages, subscribeColdStart } from './api';

describe('Task 5: apiFetch path normalization & abort signal', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('normalizes a missing leading slash before cold-start tracking', async () => {
    let release!: () => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise((resolve) => {
            release = () => resolve({ ok: true, json: async () => ({}) });
          })
      )
    );
    const listener = vi.fn();
    const unsubscribe = subscribeColdStart(listener);
    const p = apiFetch('api/rooms');
    await vi.advanceTimersByTimeAsync(3000);
    expect(listener).toHaveBeenCalledWith(true);
    release();
    await p;
    expect(listener).toHaveBeenLastCalledWith(false);
    unsubscribe();
  });

  it('forwards the AbortSignal to fetch', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    await apiFetch('/api/rooms', { signal: controller.signal });
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.signal).toBe(controller.signal);
  });
});

describe('Task 9: fetchRoomMessages query building', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('encodes limit, beforeCursor, and afterCursor via URLSearchParams and forwards AbortSignal', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ messages: [], hasMore: false, nextCursor: null }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const controller = new AbortController();
    const cursor = '2026-12-10T10:00:05.000Z|675303c19b4c5d6e7f890301';

    await fetchRoomMessages('r1', { limit: 30, beforeCursor: cursor, signal: controller.signal });
    const [url1, init1] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const parsed1 = new URL(url1);
    expect(parsed1.pathname).toBe('/api/rooms/r1/messages');
    expect(parsed1.searchParams.get('limit')).toBe('30');
    expect(parsed1.searchParams.get('beforeCursor')).toBe(cursor);
    expect(url1).toContain(`beforeCursor=${encodeURIComponent(cursor)}`);
    expect(init1.signal).toBe(controller.signal);

    await fetchRoomMessages('r1', { limit: 100, afterCursor: cursor });
    const [url2] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    const parsed2 = new URL(url2);
    expect(parsed2.searchParams.get('limit')).toBe('100');
    expect(parsed2.searchParams.get('afterCursor')).toBe(cursor);
    expect(parsed2.searchParams.get('beforeCursor')).toBeNull();

    await fetchRoomMessages('r1');
    const [url3] = fetchMock.mock.calls[2] as unknown as [string, RequestInit];
    expect(new URL(url3).search).toBe('');
  });
});
