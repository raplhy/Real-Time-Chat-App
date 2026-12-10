import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PresenceUser, RoomDTO, UserDTO } from '../../types/contracts';
import { useAuthStore } from '../../stores/useAuthStore';
import { useChatStore } from '../../stores/useChatStore';
import { ChatHeader } from './ChatHeader';

const ALEX: UserDTO = {
  id: 'u-alex',
  username: 'Alex',
  email: 'alex@demo.pulsechat.dev',
  avatarColor: '#0D9488',
  isDemo: true,
};

const MAYA: PresenceUser = {
  id: 'u-maya',
  username: 'Maya',
  avatarColor: '#D97706',
};

const SAM: PresenceUser = {
  id: 'u-sam',
  username: 'Sam',
  avatarColor: '#2563EB',
};

const GENERAL: RoomDTO = {
  id: 'r1',
  name: 'General',
  slug: 'general',
  description: 'General chat',
  isDefault: true,
  onlineCount: 0,
  lastMessageAt: null,
  createdAt: '2026-12-10T00:00:00.000Z',
};

describe('Task 10: ChatHeader & PresencePopover', () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: ALEX,
      token: 'jwt-alex',
      status: 'authenticated',
      authBanner: null,
    });
    useChatStore.getState().reset();
    useChatStore.setState({
      rooms: [GENERAL],
      activeRoomId: GENERAL.id,
    });
  });

  afterEach(() => {
    cleanup();
    useChatStore.getState().reset();
  });

  it('renders interactive online pill button with accessibility attributes and live count', () => {
    useChatStore.getState().setRoomPresence(GENERAL.id, [
      { id: ALEX.id, username: ALEX.username, avatarColor: ALEX.avatarColor },
      MAYA,
    ]);

    render(<ChatHeader />);

    const trigger = screen.getByRole('button', { name: /2 online/i });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger).toHaveAttribute('aria-controls', 'presence-popover');
  });

  it('opens popover showing deduplicated users, deterministic WCAG avatar colors, and (you) marker', () => {
    useChatStore.getState().setRoomPresence(GENERAL.id, [
      { id: ALEX.id, username: ALEX.username, avatarColor: ALEX.avatarColor },
      MAYA,
      SAM,
    ]);

    render(<ChatHeader />);

    const trigger = screen.getByRole('button', { name: /3 online/i });
    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const dialog = screen.getByRole('dialog', { name: /Online in #general/i });
    expect(dialog).toHaveAttribute('id', 'presence-popover');
    expect(screen.getByText('Online in #general (3)')).toBeInTheDocument();
    expect(screen.getByText('Alex')).toBeInTheDocument();
    expect(screen.getByText('(you)')).toBeInTheDocument();
    expect(screen.getByText('Maya')).toBeInTheDocument();
    expect(screen.getByText('Sam')).toBeInTheDocument();

    // WCAG contrast check: #0D9488 & #D97706 use #0B0F17; #2563EB uses #FFFFFF
    const alexAvatar = screen.getByText('A');
    const mayaAvatar = screen.getByText('M');
    const samAvatar = screen.getByText('S');
    expect(alexAvatar).toHaveStyle({ backgroundColor: '#0D9488', color: '#0B0F17' });
    expect(mayaAvatar).toHaveStyle({ backgroundColor: '#D97706', color: '#0B0F17' });
    expect(samAvatar).toHaveStyle({ backgroundColor: '#2563EB', color: '#FFFFFF' });
  });

  it('shows empty state when no users are online and renders large lists in bounded scrollable container', () => {
    useChatStore.getState().setRoomPresence(GENERAL.id, [], 0);
    const { rerender } = render(<ChatHeader />);

    fireEvent.click(screen.getByRole('button', { name: /0 online/i }));
    expect(screen.getByText('No one else online right now')).toBeInTheDocument();

    const manyUsers: PresenceUser[] = Array.from({ length: 25 }, (_, i) => ({
      id: `u-${i}`,
      username: `User${i}`,
      avatarColor: '#0E7490',
    }));
    useChatStore.getState().setRoomPresence(GENERAL.id, manyUsers, 25);
    rerender(<ChatHeader />);

    const list = screen.getByRole('list');
    expect(list.className).toContain('max-h-[280px]');
    expect(list.className).toContain('overflow-y-auto');
    expect(screen.getAllByRole('listitem')).toHaveLength(25);
  });

  it('dismisses on Escape and outside click, returning focus to the trigger button', () => {
    useChatStore.getState().setRoomPresence(GENERAL.id, [MAYA], 1);
    render(
      <div>
        <ChatHeader />
        <button type="button">Outside</button>
      </div>
    );

    const trigger = screen.getByRole('button', { name: /1 online/i });
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });
});
