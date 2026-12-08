import { useChatStore } from '../../stores/useChatStore';

export function ChatHeader() {
  const room = useChatStore((s) => s.rooms.find((r) => r.id === s.activeRoomId));
  const online = useChatStore((s) =>
    s.activeRoomId ? (s.onlineCountByRoom[s.activeRoomId] ?? 0) : 0
  );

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
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#263147] bg-[#1A2234] px-2.5 py-1 text-xs text-[#94A3B8]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" aria-hidden="true" />
        <span className="tabular-nums">{online} online</span>
      </span>
    </header>
  );
}
