import { Hash } from 'lucide-react';
import type { RoomDTO } from '../../types/contracts';

interface RoomItemProps {
  room: RoomDTO;
  active: boolean;
  onlineCount: number;
  onSelect: () => void;
}

export function RoomItem({ room, active, onlineCount, onSelect }: RoomItemProps) {
  const base =
    'relative flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 md:min-h-[36px]';
  const state = active
    ? 'bg-[#1A2234] text-[#F8FAFC] before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-r before:bg-[#2DD4BF]'
    : 'text-[#94A3B8] hover:bg-[#232E45] hover:text-[#F8FAFC]';

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? 'page' : undefined}
      className={`${base} ${state}`}
    >
      <span className="flex min-w-0 items-center gap-2">
        <Hash
          className={`h-4 w-4 shrink-0 ${active ? 'text-[#2DD4BF]' : 'text-[#8B9BB4]'}`}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span className="truncate">{room.slug}</span>
      </span>
      {onlineCount > 0 && (
        <span className="inline-flex items-center gap-1 rounded-md bg-[#232E45] px-1.5 py-0.5 text-[11px] tabular-nums text-[#94A3B8]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" aria-hidden="true" />
          <span aria-label={`${onlineCount} online`}>{onlineCount}</span>
        </span>
      )}
    </button>
  );
}
