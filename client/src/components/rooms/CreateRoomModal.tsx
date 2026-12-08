import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, RefObject } from 'react';
import { Loader2 } from 'lucide-react';
import { ApiError } from '../../lib/api';
import { useChatStore } from '../../stores/useChatStore';

interface CreateRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  triggerRef?: RefObject<HTMLElement | null>;
}

export function slugifyRoomName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const inputClass =
  'w-full rounded-lg border border-[#263147] bg-[#1A2234] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#8B9BB4] transition-colors focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 disabled:opacity-50 aria-[invalid=true]:border-[#F87171]';

export function CreateRoomModal({ isOpen, onClose, triggerRef }: CreateRoomModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const uid = useId();
  const nameId = `${uid}-name`;
  const descId = `${uid}-desc`;
  const errorId = `${uid}-error`;

  const trimmed = name.trim();
  const slug = slugifyRoomName(trimmed);
  const nameValid = trimmed.length >= 2 && trimmed.length <= 32 && slug.length > 0;

  const close = () => {
    onClose();
    triggerRef?.current?.focus();
  };

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setDescription('');
    setError(null);
    setSubmitting(false);
    nameRef.current?.focus();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
        triggerRef?.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, submitting, onClose, triggerRef]);

  if (!isOpen) return null;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || !nameValid) return;
    setSubmitting(true);
    setError(null);
    try {
      const desc = description.trim();
      await useChatStore.getState().createRoom({
        name: trimmed,
        ...(desc ? { description: desc } : {}),
      });
      setSubmitting(false);
      close();
    } catch (err) {
      setSubmitting(false);
      if (err instanceof ApiError && err.status === 409) {
        setError('A room with that name already exists. Try a different name.');
      } else if (err instanceof ApiError && err.status === 400) {
        setError(err.message || 'Please check the room name and description.');
      } else {
        setError('Unable to create room. Please try again.');
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-room-title"
        className="w-full max-w-md rounded-xl border border-[#263147] bg-[#1A2234] p-6 shadow-2xl shadow-black/60"
      >
        <h2 id="create-room-title" className="text-lg font-semibold text-[#F8FAFC]">
          Create a room
        </h2>
        <form onSubmit={onSubmit} className="mt-4 space-y-4" noValidate>
          <div>
            <label htmlFor={nameId} className="mb-1 block text-xs font-medium text-[#94A3B8]">
              Room name
            </label>
            <input
              id={nameId}
              ref={nameRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={32}
              disabled={submitting}
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? errorId : undefined}
              placeholder="Design critique"
              className={inputClass}
            />
            <div className="mt-2 min-h-[22px]">
              {slug && (
                <span className="rounded-md border border-[#263147] bg-[#0B0F17] px-2 py-0.5 text-xs font-medium text-[#2DD4BF]">
                  #{slug}
                </span>
              )}
            </div>
          </div>
          <div>
            <label htmlFor={descId} className="mb-1 block text-xs font-medium text-[#94A3B8]">
              Description (optional)
            </label>
            <input
              id={descId}
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={160}
              disabled={submitting}
              className={inputClass}
            />
          </div>
          {error && (
            <p
              id={errorId}
              role="alert"
              className="rounded-lg border border-[#F87171]/30 bg-[#F87171]/12 px-3 py-2 text-xs text-[#F87171]"
            >
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={close}
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#263147] bg-[#1A2234] px-3 py-2 text-sm font-medium text-[#F8FAFC] transition-colors hover:bg-[#232E45] focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !nameValid}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0D6B63] px-4 py-2 text-sm font-medium text-[#FFFFFF] transition-colors hover:bg-[#0F766E] active:opacity-90 focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {submitting ? 'Creating...' : 'Create room'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
