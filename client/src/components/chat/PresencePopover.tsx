import { useEffect, useRef, type RefObject } from 'react';
import { getAvatarTextColor } from '../../lib/formatters';
import type { PresenceUser } from '../../types/contracts';

interface PresencePopoverProps {
  roomSlug: string;
  users: PresenceUser[];
  onlineCount: number;
  currentUserId: string | undefined;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

export function PresencePopover({
  roomSlug,
  users,
  onlineCount,
  currentUserId,
  triggerRef,
  onClose,
}: PresencePopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        triggerRef.current?.focus();
      }
    };

    const handleMouseDown = (event: MouseEvent): void => {
      const target = event.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      onClose();
      triggerRef.current?.focus();
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [onClose, triggerRef]);

  return (
    <div
      ref={popoverRef}
      id="presence-popover"
      role="dialog"
      aria-label={`Online in #${roomSlug}`}
      className="absolute right-3 top-[60px] z-30 w-64 max-w-[calc(100vw-24px)] rounded-xl border border-[#263147] bg-[#1A2234] p-2 shadow-xl shadow-black/50"
    >
      <div className="border-b border-[#263147] px-2 py-1.5 text-xs font-semibold text-[#F8FAFC] tabular-nums">
        Online in #{roomSlug} ({onlineCount})
      </div>
      {users.length === 0 ? (
        <p className="px-2 py-3 text-xs text-[#94A3B8]">No one else online right now</p>
      ) : (
        <ul className="mt-1 max-h-[280px] space-y-0.5 overflow-y-auto">
          {users.map((u) => {
            const initial = u.username.charAt(0).toUpperCase() || '?';
            const textColor = getAvatarTextColor(u.avatarColor);
            const isSelf = currentUserId !== undefined && u.id === currentUserId;
            return (
              <li
                key={u.id}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-[#F8FAFC] hover:bg-[#232E45]"
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: u.avatarColor, color: textColor }}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold"
                >
                  {initial}
                </span>
                <span className="min-w-0 truncate font-medium">{u.username}</span>
                {isSelf && <span className="shrink-0 text-[11px] text-[#8B9BB4]">(you)</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
