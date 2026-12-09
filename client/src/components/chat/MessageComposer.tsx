import { useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import { Send } from 'lucide-react';
import { useChatStore } from '../../stores/useChatStore';

const MAX_LENGTH = 2000;
const COUNTER_THRESHOLD = 1600;
const MAX_TEXTAREA_HEIGHT_PX = 104;

export function MessageComposer() {
  const activeRoomId = useChatStore((s) => s.activeRoomId);
  const activeRoomSlug = useChatStore((s) =>
    s.activeRoomId ? (s.rooms.find((r) => r.id === s.activeRoomId)?.slug ?? null) : null
  );

  const [value, setValue] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isComposingRef = useRef(false);

  const isOverLimit = value.length > MAX_LENGTH;
  const showCounter = value.length >= COUNTER_THRESHOLD;
  const canSend = Boolean(activeRoomId) && value.trim().length > 0 && !isOverLimit;

  const adjustHeight = (el: HTMLTextAreaElement): void => {
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT_PX)}px`;
  };

  const submit = (): void => {
    if (!canSend) return;
    useChatStore.getState().sendMessage(value);
    setValue('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>): void => {
    setValue(e.target.value);
    adjustHeight(e.target);
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    submit();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key !== 'Enter' || e.shiftKey) return;
    if (e.nativeEvent.isComposing || isComposingRef.current) return;
    e.preventDefault();
    submit();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="shrink-0 border-t border-[#263147] bg-[#111827] px-3 py-2.5 md:px-4"
    >
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={() => {
              isComposingRef.current = false;
            }}
            aria-label="Message input"
            placeholder={activeRoomSlug ? `Message #${activeRoomSlug}` : 'Select a room'}
            className={`block max-h-[104px] w-full resize-none overflow-y-auto rounded-lg border ${
              isOverLimit ? 'border-[#F87171]' : 'border-[#263147]'
            } bg-[#1A2234] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#8B9BB4] focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2`}
          />
          {showCounter && (
            <div className="mt-1 flex justify-end">
              <span
                className={`text-[11px] tabular-nums ${
                  isOverLimit ? 'text-[#F87171]' : 'text-[#8B9BB4]'
                }`}
              >
                {value.length} / {MAX_LENGTH}
              </span>
            </div>
          )}
        </div>
        <button
          type="submit"
          disabled={!canSend}
          aria-label="Send message"
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg bg-[#0D6B63] px-3 text-[#FFFFFF] transition-colors hover:bg-[#0F766E] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 md:min-h-[40px]"
        >
          <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
