import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatDateDivider,
  formatMessageTime,
  getAvatarTextColor,
  shouldGroupWithPrevious,
} from './formatters';
import { AVATAR_COLORS } from '../types/contracts';
import type { ClientMessage } from '../types/contracts';

const m = (senderId: string, createdAt: string): ClientMessage => ({
  id: `${senderId}-${createdAt}`,
  roomId: 'r1',
  clientMessageId: `c-${createdAt}`,
  sender: { id: senderId, username: senderId, avatarColor: '#0D9488' },
  content: 'x',
  createdAt,
  cursor: `${createdAt}|x`,
  status: 'sent',
});

describe('Task 5: formatters', () => {
  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 8, 12, 0).getTime());
  });
  afterEach(() => vi.restoreAllMocks());

  it('formatMessageTime returns a short time string', () => {
    const iso = new Date(2026, 11, 8, 9, 5).toISOString();
    expect(formatMessageTime(iso)).toMatch(/9:05/);
  });

  it('formatDateDivider returns Today, Yesterday, or a calendar date', () => {
    const now = new Date(2026, 11, 8, 12, 0);
    expect(formatDateDivider(new Date(2026, 11, 8, 1, 0).toISOString(), now)).toBe('Today');
    expect(formatDateDivider(new Date(2026, 11, 7, 23, 0).toISOString(), now)).toBe('Yesterday');
    expect(formatDateDivider(new Date(2026, 11, 5, 10, 0).toISOString(), now)).toBe('Dec 5, 2026');
  });

  it('shouldGroupWithPrevious groups same sender within 3 minutes on the same day', () => {
    const a = m('u1', new Date(2026, 11, 8, 10, 0, 0).toISOString());
    expect(shouldGroupWithPrevious(a, m('u1', new Date(2026, 11, 8, 10, 3, 0).toISOString()))).toBe(true);
    expect(shouldGroupWithPrevious(a, m('u1', new Date(2026, 11, 8, 10, 3, 1).toISOString()))).toBe(false);
    expect(shouldGroupWithPrevious(a, m('u2', new Date(2026, 11, 8, 10, 1, 0).toISOString()))).toBe(false);
    expect(shouldGroupWithPrevious(undefined, a)).toBe(false);
  });

  it('shouldGroupWithPrevious does not group across midnight', () => {
    const a = m('u1', new Date(2026, 11, 7, 23, 59, 0).toISOString());
    const b = m('u1', new Date(2026, 11, 8, 0, 1, 0).toISOString());
    expect(shouldGroupWithPrevious(a, b)).toBe(false);
  });

  it('getAvatarTextColor picks dark text only for teal and amber', () => {
    for (const c of AVATAR_COLORS) {
      expect(getAvatarTextColor(c)).toBe(c === '#0D9488' || c === '#D97706' ? '#0B0F17' : '#FFFFFF');
    }
  });
});
