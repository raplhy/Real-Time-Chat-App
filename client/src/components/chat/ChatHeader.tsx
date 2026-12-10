import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useChatStore } from '../../stores/useChatStore';
import type { PresenceUser } from '../../types/contracts';
import { PresencePopover } from './PresencePopover';

const EMPTY_USERS: PresenceUser[] = [];

export function ChatHeader() {
  const room = useChatStore((s) => s.rooms.find((r) => r.id === s.activeRoomId));
  const activeRoomId = useChatStore((s) => s.activeRoomId);
  const online = useChatStore((s) =>
    s.activeRoomId ? (s.onlineCountByRoom[s.activeRoomId] ?? 0) : 0
  );
  const onlineUsers = useChatStore((s) =>
    s.activeRoomId ? (s.onlineUsersByRoom[s.activeRoomId] ?? EMPTY_USERS) : EMPTY_USERS
  );
  const currentUserId = useAuthStore((s) => s.user?.id);

  const [popoverOpen, setPopoverOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setPopoverOpen(false);
  }, [activeRoomId]);

  const handleClose = useCallback(() => {
    setPopoverOpen(false);
  }, []);

  return (
    <header className="relative flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#263147] bg-[#111827] px-3 md:px-4">
      <div className="flex min-w-0 items-center gap-3">
        {room ? (
          <>
            <h1 className="shrink-0 text-base font-semibold text-[#F8FAFC]">#{room.slug}</h1>
            {room.description && (
              <p className="hidden min-w-0 truncate text-xs text-[#94A3B8] sm:block">
                {room.description}
              </p>
            )}
          </>
        ) : (
          <div className="h-5 w-32 animate-pulse rounded bg-[#1A2234]" aria-hidden="true" />
        )}
      </div>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={popoverOpen}
        aria-haspopup="dialog"
        aria-controls="presence-popover"
        onClick={() => setPopoverOpen((prev) => !prev)}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs text-[#94A3B8] transition-colors hover:bg-[#232E45] hover:text-[#F8FAFC] focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 ${
          popoverOpen ? 'border-[#2DD4BF]/50 bg-[#232E45] text-[#F8FAFC]' : 'border-[#263147] bg-[#1A2234]'
        }`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" aria-hidden="true" />
        <span className="tabular-nums">{online} online</span>
      </button>
      {popoverOpen && room && (
        <PresencePopover
          roomSlug={room.slug}
          users={onlineUsers}
          onlineCount={online}
          currentUserId={currentUserId}
          triggerRef={triggerRef}
          onClose={handleClose}
        />
      )}
    </header>
  );
}
