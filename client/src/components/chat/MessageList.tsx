import { Fragment } from 'react';
import { Hash } from 'lucide-react';
import { MessageBubble } from './MessageBubble';
import { useChatStore } from '../../stores/useChatStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { formatDateDivider, shouldGroupWithPrevious } from '../../lib/formatters';

const SKELETON_WIDTHS = ['w-[55%]', 'w-[40%]', 'w-[65%]', 'w-[45%]', 'w-[60%]'];

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function MessageList() {
  const activeRoomId = useChatStore((s) => s.activeRoomId);
  const slice = useChatStore((s) => (s.activeRoomId ? s.messagesByRoom[s.activeRoomId] : undefined));
  const room = useChatStore((s) => s.rooms.find((r) => r.id === s.activeRoomId));
  const currentUserId = useAuthStore((s) => s.user?.id);

  const items = slice?.items ?? [];
  const loading = !slice || slice.loadingInitial || (!slice.initialized && !slice.error);

  return (
    <div
      role="log"
      aria-live="polite"
      aria-relevant="additions"
      aria-label="Messages"
      className="relative flex-1 overflow-y-auto px-4 py-4"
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
        <div role="alert" className="mx-auto mt-8 max-w-sm rounded-lg border border-[#F87171]/30 bg-[#F87171]/12 p-4 text-center text-sm text-[#F87171]">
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

      {!loading && !slice?.error &&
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
  );
}
