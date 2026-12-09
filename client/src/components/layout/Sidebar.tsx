import type { Ref } from 'react';
import { LogOut, MessageSquare, Plus } from 'lucide-react';
import { RoomItem } from '../rooms/RoomItem';
import { useAuthStore } from '../../stores/useAuthStore';
import { useChatStore } from '../../stores/useChatStore';
import { useSocketStore, type SocketStatus } from '../../stores/useSocketStore';
import { getAvatarTextColor } from '../../lib/formatters';

const SOCKET_STATUS_META: Record<SocketStatus, { colorClass: string; label: string }> = {
  connected: { colorClass: 'bg-[#22C55E]', label: 'Online' },
  connecting: { colorClass: 'bg-[#F59E0B]', label: 'Connecting' },
  reconnecting: { colorClass: 'bg-[#F59E0B]', label: 'Reconnecting' },
  disconnected: { colorClass: 'bg-[#F87171]', label: 'Offline' },
};

interface SidebarProps {
  onNewRoom: () => void;
  onLogout: () => void;
  newRoomButtonRef?: Ref<HTMLButtonElement>;
}

export function Sidebar({ onNewRoom, onLogout, newRoomButtonRef }: SidebarProps) {
  const user = useAuthStore((s) => s.user);
  const rooms = useChatStore((s) => s.rooms);
  const roomsLoading = useChatStore((s) => s.roomsLoading);
  const roomsError = useChatStore((s) => s.roomsError);
  const activeRoomId = useChatStore((s) => s.activeRoomId);
  const onlineCountByRoom = useChatStore((s) => s.onlineCountByRoom);
  const socketStatus = useSocketStore((s) => s.status);
  const statusMeta = SOCKET_STATUS_META[socketStatus];

  return (
    <aside
      aria-label="Chat rooms"
      className="flex w-[260px] shrink-0 flex-col border-r border-[#263147] bg-[#111827]"
    >
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#263147] px-4">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-[#2DD4BF]" strokeWidth={1.75} aria-hidden="true" />
          <span className="text-base font-semibold text-[#F8FAFC]">PulseChat</span>
        </div>
        <span
          className={`h-2 w-2 rounded-full ${statusMeta.colorClass}`}
          role="img"
          aria-label={statusMeta.label}
        />
      </div>

      <nav aria-label="Channels" className="flex-1 overflow-y-auto px-2 py-3">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-xs font-medium text-[#94A3B8]">Channels</h2>
          <button
            type="button"
            ref={newRoomButtonRef}
            onClick={onNewRoom}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[#2DD4BF] transition-colors hover:bg-[#232E45] focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            New Room
          </button>
        </div>

        {roomsLoading && (
          <div className="space-y-1" aria-busy="true" data-testid="rooms-skeleton">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-8 animate-pulse rounded-lg bg-[#1A2234]" />
            ))}
          </div>
        )}

        {!roomsLoading && roomsError && (
          <div role="alert" className="rounded-lg border border-[#F87171]/30 bg-[#F87171]/12 p-3 text-xs text-[#F87171]">
            <p>{roomsError}</p>
            <button
              type="button"
              onClick={() => void useChatStore.getState().fetchRooms()}
              className="mt-2 rounded-md border border-[#263147] bg-[#1A2234] px-2 py-1 text-xs font-medium text-[#F8FAFC] transition-colors hover:bg-[#232E45] focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2"
            >
              Retry
            </button>
          </div>
        )}

        {!roomsLoading && !roomsError && (
          <ul className="space-y-0.5">
            {rooms.map((room) => (
              <li key={room.id}>
                <RoomItem
                  room={room}
                  active={room.id === activeRoomId}
                  onlineCount={onlineCountByRoom[room.id] ?? room.onlineCount}
                  onSelect={() => void useChatStore.getState().switchRoom(room.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </nav>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[#263147] p-3">
        <div className="flex min-w-0 items-center gap-2">
          {user && (
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 shrink-0 select-none items-center justify-center rounded-full text-xs font-semibold ring-1 ring-white/10"
              style={{ backgroundColor: user.avatarColor, color: getAvatarTextColor(user.avatarColor) }}
            >
              {user.username.charAt(0).toUpperCase()}
            </span>
          )}
          <span className="truncate text-sm font-medium text-[#F8FAFC]">{user?.username}</span>
        </div>
        <button
          type="button"
          onClick={onLogout}
          aria-label="Log out"
          className="inline-flex h-10 w-10 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-[#94A3B8] transition-colors hover:bg-[#232E45] hover:text-[#F87171] focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 md:min-h-0 md:min-w-0"
        >
          <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
