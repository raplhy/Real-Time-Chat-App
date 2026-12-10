import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Hash, Loader2 } from 'lucide-react';
import { MessageBubble } from './MessageBubble';
import { useChatStore } from '../../stores/useChatStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { formatDateDivider, shouldGroupWithPrevious } from '../../lib/formatters';

const SKELETON_WIDTHS = ['w-[55%]', 'w-[40%]', 'w-[65%]', 'w-[45%]', 'w-[60%]'];
const AUTO_SCROLL_THRESHOLD_PX = 120;
const LOAD_OLDER_SCROLL_TOP_PX = 40;
const LOAD_OLDER_DEBOUNCE_MS = 120;

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

interface ScrollAnchor {
  scrollHeight: number;
  scrollTop: number;
  roomId: string;
}

interface PreviousRenderState {
  roomId: string | null;
  firstKey: string | null;
  lastKey: string | null;
  count: number;
  initialized: boolean;
  loadingOlder: boolean;
}

export function MessageList() {
  const activeRoomId = useChatStore((s) => s.activeRoomId);
  const slice = useChatStore((s) => (s.activeRoomId ? s.messagesByRoom[s.activeRoomId] : undefined));
  const room = useChatStore((s) => s.rooms.find((r) => r.id === s.activeRoomId));
  const currentUserId = useAuthStore((s) => s.user?.id);

  const [hasNewMessages, setHasNewMessages] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const prependAnchorRef = useRef<ScrollAnchor | null>(null);
  const scrollTopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevStateRef = useRef<PreviousRenderState>({
    roomId: null,
    firstKey: null,
    lastKey: null,
    count: 0,
    initialized: false,
    loadingOlder: false,
  });

  const items = slice?.items ?? [];
  const loading = !slice || slice.loadingInitial || (!slice.initialized && !slice.error);
  const loadingOlder = Boolean(slice?.loadingOlder);
  const hasMoreOlder = Boolean(slice?.hasMoreOlder);
  const ready = Boolean(activeRoomId && !loading && !slice?.error && slice?.initialized);

  // Capture DOM scroll geometry BEFORE React commits new message nodes
  const preCommitMetrics = scrollRef.current
    ? {
        scrollHeight: scrollRef.current.scrollHeight,
        scrollTop: scrollRef.current.scrollTop,
        clientHeight: scrollRef.current.clientHeight,
      }
    : null;

  const clearScrollTopTimer = () => {
    if (scrollTopTimerRef.current !== null) {
      clearTimeout(scrollTopTimerRef.current);
      scrollTopTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearScrollTopTimer();
    };
  }, []);

  useEffect(() => {
    clearScrollTopTimer();
  }, [activeRoomId]);

  const triggerLoadOlder = () => {
    const state = useChatStore.getState();
    const roomId = state.activeRoomId;
    if (!roomId) return;
    const currentSlice = state.messagesByRoom[roomId];
    if (!currentSlice || currentSlice.loadingOlder || !currentSlice.hasMoreOlder) return;

    const el = scrollRef.current;
    if (el) {
      prependAnchorRef.current = {
        scrollHeight: el.scrollHeight,
        scrollTop: el.scrollTop,
        roomId,
      };
    }
    void state.loadOlderMessages(roomId);
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;

    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom <= AUTO_SCROLL_THRESHOLD_PX) {
      setHasNewMessages(false);
    }

    if (
      activeRoomId &&
      !loading &&
      !slice?.error &&
      hasMoreOlder &&
      !loadingOlder &&
      el.scrollTop <= LOAD_OLDER_SCROLL_TOP_PX
    ) {
      clearScrollTopTimer();
      scrollTopTimerRef.current = setTimeout(() => {
        scrollTopTimerRef.current = null;
        const currentEl = scrollRef.current;
        const state = useChatStore.getState();
        const currentRoomId = state.activeRoomId;
        const currentSlice = currentRoomId ? state.messagesByRoom[currentRoomId] : undefined;
        if (
          !currentEl ||
          !currentRoomId ||
          !currentSlice ||
          currentSlice.loadingInitial ||
          currentSlice.loadingOlder ||
          !currentSlice.hasMoreOlder ||
          currentEl.scrollTop > LOAD_OLDER_SCROLL_TOP_PX
        ) {
          return;
        }
        triggerLoadOlder();
      }, LOAD_OLDER_DEBOUNCE_MS);
    } else {
      clearScrollTopTimer();
    }
  };

  const handleJumpToBottom = () => {
    setHasNewMessages(false);
    const el = scrollRef.current;
    if (!el) return;
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  };

  useLayoutEffect(() => {
    const el = scrollRef.current;
    const prev = prevStateRef.current;
    const firstKey = items[0]?.clientMessageId ?? null;
    const lastKey = items[items.length - 1]?.clientMessageId ?? null;
    const count = items.length;

    if (activeRoomId !== prev.roomId) {
      prependAnchorRef.current = null;
      setHasNewMessages(false);
      if (ready && count > 0 && el) {
        el.scrollTop = el.scrollHeight;
      }
    } else if (!prev.initialized && ready) {
      prependAnchorRef.current = null;
      setHasNewMessages(false);
      if (count > 0 && el) {
        el.scrollTop = el.scrollHeight;
      }
    } else if (ready) {
      if (!prev.loadingOlder && loadingOlder && el && !prependAnchorRef.current && activeRoomId) {
        prependAnchorRef.current = {
          scrollHeight: el.scrollHeight,
          scrollTop: el.scrollTop,
          roomId: activeRoomId,
        };
      }

      const wasPrepended =
        prev.firstKey !== null &&
        firstKey !== null &&
        firstKey !== prev.firstKey &&
        items.some((m, idx) => idx > 0 && m.clientMessageId === prev.firstKey);

      if (wasPrepended) {
        if (el) {
          const anchor =
            (prependAnchorRef.current?.roomId === activeRoomId ? prependAnchorRef.current : null) ??
            preCommitMetrics;
          if (anchor) {
            el.scrollTop = el.scrollHeight - anchor.scrollHeight + anchor.scrollTop;
          }
        }
        prependAnchorRef.current = null;
      } else if (lastKey !== null && lastKey !== prev.lastKey) {
        const newestMessage = items[items.length - 1];
        const isOwnLatest = newestMessage.sender.id === currentUserId;
        const metrics =
          preCommitMetrics ??
          (el
            ? {
                scrollHeight: el.scrollHeight,
                scrollTop: el.scrollTop,
                clientHeight: el.clientHeight,
              }
            : null);
        const distanceFromBottom = metrics
          ? metrics.scrollHeight - metrics.scrollTop - metrics.clientHeight
          : 0;
        const wasNearBottom = distanceFromBottom <= AUTO_SCROLL_THRESHOLD_PX;

        if (isOwnLatest || wasNearBottom) {
          if (el) {
            el.scrollTop = el.scrollHeight;
          }
          setHasNewMessages(false);
        } else {
          setHasNewMessages(true);
        }
      }

      if (!loadingOlder && prependAnchorRef.current?.roomId === activeRoomId) {
        prependAnchorRef.current = null;
      }
    }

    prevStateRef.current = {
      roomId: activeRoomId,
      firstKey,
      lastKey,
      count,
      initialized: ready,
      loadingOlder,
    };
  }, [activeRoomId, items, ready, loadingOlder, currentUserId]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Messages"
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 py-4"
      >
        {activeRoomId && loading && (
          <div className="space-y-4" aria-busy="true" data-testid="messages-skeleton">
            {SKELETON_WIDTHS.map((w, i) => (
              <div key={i} className={`flex ${i % 2 === 0 ? 'justify-start' : 'justify-end'}`}>
                <div
                  className={`h-10 ${w} animate-pulse rounded-2xl ${
                    i % 2 === 0 ? 'bg-[#1A2234]' : 'bg-[#0D6B63]/30'
                  }`}
                />
              </div>
            ))}
          </div>
        )}

        {activeRoomId && !loading && slice?.error && (
          <div
            role="alert"
            className="mx-auto mt-8 max-w-sm rounded-lg border border-[#F87171]/30 bg-[#F87171]/12 p-4 text-center text-sm text-[#F87171]"
          >
            <p>{slice.error}</p>
            <button
              type="button"
              onClick={() => void useChatStore.getState().switchRoom(activeRoomId)}
              className="mt-3 rounded-lg border border-[#263147] bg-[#1A2234] px-3 py-2 text-sm font-medium text-[#F8FAFC] transition-colors hover:bg-[#232E45] focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2"
            >
              Retry
            </button>
          </div>
        )}

        {activeRoomId && !loading && !slice?.error && items.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#1A2234]">
              <Hash className="h-6 w-6 text-[#2DD4BF]" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-[#F8FAFC]">#{room?.slug}</h2>
            {room?.description && <p className="mt-1 text-sm text-[#94A3B8]">{room.description}</p>}
            <p className="mt-2 text-sm text-[#8B9BB4]">No messages yet. Start the conversation!</p>
          </div>
        )}

        {activeRoomId && !loading && !slice?.error && hasMoreOlder && (
          <div className="mb-4 flex justify-center">
            <button
              type="button"
              disabled={loadingOlder}
              aria-busy={loadingOlder}
              onClick={triggerLoadOlder}
              className="inline-flex items-center gap-2 rounded-full border border-[#263147] bg-[#1A2234] px-3.5 py-1.5 text-xs font-medium text-[#94A3B8] transition-colors hover:bg-[#232E45] hover:text-[#F8FAFC] focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loadingOlder && (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin text-[#2DD4BF]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
              <span>Load older messages</span>
            </button>
          </div>
        )}

        {!loading &&
          !slice?.error &&
          items.map((message, i) => {
            const prev = items[i - 1];
            const newDay = !prev || dayKey(prev.createdAt) !== dayKey(message.createdAt);
            const grouped = !newDay && shouldGroupWithPrevious(prev, message);
            return (
              <Fragment key={message.clientMessageId}>
                {newDay && (
                  <div className="my-4 flex items-center gap-3">
                    <div className="h-px flex-1 bg-[#263147]" />
                    <span className="text-[11px] font-medium text-[#8B9BB4]">
                      {formatDateDivider(message.createdAt)}
                    </span>
                    <div className="h-px flex-1 bg-[#263147]" />
                  </div>
                )}
                <MessageBubble
                  message={message}
                  isOwn={message.sender.id === currentUserId}
                  grouped={grouped}
                  isFirst={i === 0}
                />
              </Fragment>
            );
          })}
      </div>

      {hasNewMessages && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
          <button
            type="button"
            onClick={handleJumpToBottom}
            className="pointer-events-auto rounded-full bg-[#0D6B63] px-3.5 py-1.5 text-xs font-medium text-[#FFFFFF] shadow-lg transition-colors hover:bg-[#0F766E] focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2"
          >
            New messages ↓
          </button>
        </div>
      )}
    </div>
  );
}
