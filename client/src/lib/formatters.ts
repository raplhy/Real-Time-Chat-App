import type { ClientMessage } from '../types/contracts';

const GROUP_WINDOW_MS = 3 * 60 * 1000;

function sameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function formatMessageTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function formatDateDivider(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (sameCalendarDay(date, now)) return 'Today';
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameCalendarDay(date, yesterday)) return 'Yesterday';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function shouldGroupWithPrevious(
  prev: ClientMessage | undefined,
  curr: ClientMessage
): boolean {
  if (!prev || prev.sender.id !== curr.sender.id) return false;
  const a = new Date(prev.createdAt);
  const b = new Date(curr.createdAt);
  if (!sameCalendarDay(a, b)) return false;
  return Math.abs(b.getTime() - a.getTime()) <= GROUP_WINDOW_MS;
}

export function getAvatarTextColor(bgHex: string): '#0B0F17' | '#FFFFFF' {
  const upper = bgHex.toUpperCase();
  return upper === '#0D9488' || upper === '#D97706' ? '#0B0F17' : '#FFFFFF';
}
