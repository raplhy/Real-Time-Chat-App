import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, subscribeColdStart } from './api';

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
