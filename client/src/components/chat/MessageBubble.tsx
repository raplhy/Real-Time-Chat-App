import { Check } from 'lucide-react';
import type { ClientMessage } from '../../types/contracts';
import { formatMessageTime, getAvatarTextColor } from '../../lib/formatters';

interface MessageBubbleProps {
  message: ClientMessage;
  isOwn: boolean;
  grouped: boolean;
  isFirst?: boolean;
}

export function MessageBubble({ message, isOwn, grouped, isFirst = false }: MessageBubbleProps) {
  const margin = isFirst ? '' : grouped ? 'mt-1' : 'mt-4';
  const time = formatMessageTime(message.createdAt);

  if (isOwn) {
    return (
      <div className={`flex ${margin}`}>
        <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-[#0D6B63] px-3.5 py-2 text-sm leading-relaxed text-[#FFFFFF] md:max-w-[75%]">
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
          <div className="mt-0.5 flex items-center justify-end gap-1 text-[11px] tabular-nums text-[#CCFBF1]">
            <span>{time}</span>
            {message.status === 'sent' && (
              <Check className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex max-w-[85%] items-start gap-2.5 md:max-w-[75%] ${margin}`}>
      {grouped ? (
        <span className="w-7 shrink-0" aria-hidden="true" />
      ) : (
        <span
          aria-hidden="true"
          className="inline-flex h-7 w-7 shrink-0 select-none items-center justify-center rounded-full text-xs font-semibold ring-1 ring-white/10"
          style={{
            backgroundColor: message.sender.avatarColor,
            color: getAvatarTextColor(message.sender.avatarColor),
          }}
        >
          {message.sender.username.charAt(0).toUpperCase()}
        </span>
      )}
      <div className="min-w-0">
        {!grouped && (
          <div className="mb-0.5 flex items-baseline gap-2">
            <span className="truncate text-[13px] font-medium text-[#F8FAFC]">
              {message.sender.username}
            </span>
            <span className="text-[11px] tabular-nums text-[#94A3B8]">{time}</span>
          </div>
        )}
        <div className="rounded-2xl rounded-bl-sm border border-[#263147] bg-[#1A2234] px-3.5 py-2 text-sm leading-relaxed text-[#F8FAFC]">
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
        </div>
      </div>
    </div>
  );
}
