import type { ErrorCode, ErrorEnvelope, MessageDTO } from '../types/contracts';

export const TOKEN_STORAGE_KEY = 'pulsechat_token';

const COLD_START_THRESHOLD_MS = 3000;

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: Record<string, string[]>;

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    details?: Record<string, string[]>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type ColdStartListener = (active: boolean) => void;

const coldStartListeners = new Set<ColdStartListener>();
const activeColdStartRequests = new Set<symbol>();

function notifyColdStart(active: boolean): void {
  for (const listener of coldStartListeners) {
    listener(active);
  }
}

export function subscribeColdStart(listener: ColdStartListener): () => void {
  coldStartListeners.add(listener);
  return () => {
    coldStartListeners.delete(listener);
  };
}

function shouldTrackColdStart(path: string): boolean {
  return path.startsWith('/api/auth/') || path === '/api/rooms' || path.startsWith('/api/rooms/');
}

function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_URL;
  return (configured && configured.trim().length > 0 ? configured : 'http://localhost:5000').replace(
    /\/+$/,
    ''
  );
}

export interface ApiFetchOptions extends RequestInit {
  skipAuth?: boolean;
}

export async function apiFetch<T>(path: string, opts: ApiFetchOptions = {}): Promise<T> {
  const { skipAuth = false, headers: rawHeaders, ...rest } = opts;
  const headers = new Headers(rawHeaders);

  if (rest.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!skipAuth) {
    const token = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const trackColdStart = shouldTrackColdStart(normalizedPath);
  const requestId = Symbol('cold-start-request');
  let coldStartTimer: ReturnType<typeof setTimeout> | null = null;

  if (trackColdStart) {
    coldStartTimer = setTimeout(() => {
      const wasInactive = activeColdStartRequests.size === 0;
      activeColdStartRequests.add(requestId);
      if (wasInactive) {
        notifyColdStart(true);
      }
    }, COLD_START_THRESHOLD_MS);
  }

  const url = `${getApiBaseUrl()}${normalizedPath}`;

  try {
    const response = await fetch(url, {
      ...rest,
      headers,
    });

    if (!response.ok) {
      let parsed: Partial<ErrorEnvelope> | null = null;
      try {
        parsed = (await response.json()) as Partial<ErrorEnvelope>;
      } catch {
        parsed = null;
      }

      const code: ErrorCode = parsed?.error?.code ?? 'INTERNAL_ERROR';
      const message =
        parsed?.error?.message ?? `Request failed with status ${response.status}`;
      const details = parsed?.error?.details;

      throw new ApiError(response.status, code, message, details);
    }

    return (await response.json()) as T;
  } finally {
    if (coldStartTimer !== null) {
      clearTimeout(coldStartTimer);
    }
    if (activeColdStartRequests.delete(requestId) && activeColdStartRequests.size === 0) {
      notifyColdStart(false);
    }
  }
}

export interface FetchRoomMessagesParams {
  limit?: number;
  beforeCursor?: string;
  afterCursor?: string;
  signal?: AbortSignal;
}

export interface RoomMessagesPage {
  messages: MessageDTO[];
  hasMore: boolean;
  nextCursor: string | null;
}

export function fetchRoomMessages(
  roomId: string,
  params: FetchRoomMessagesParams = {}
): Promise<RoomMessagesPage> {
  const search = new URLSearchParams();
  if (params.limit !== undefined) {
    search.set('limit', String(params.limit));
  }
  if (params.beforeCursor !== undefined) {
    search.set('beforeCursor', params.beforeCursor);
  }
  if (params.afterCursor !== undefined) {
    search.set('afterCursor', params.afterCursor);
  }
  const query = search.toString();
  const basePath = `/api/rooms/${encodeURIComponent(roomId)}/messages`;
  const path = query.length > 0 ? `${basePath}?${query}` : basePath;
  return apiFetch<RoomMessagesPage>(path, { signal: params.signal });
}
