import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MessageList } from './MessageList';
import { useAuthStore } from '../../stores/useAuthStore';
import { useChatStore } from '../../stores/useChatStore';
import type { ClientMessage, MessageSenderDTO, RoomDTO, UserDTO } from '../../types/contracts';

const ALEX: UserDTO = {
  id: 'u-alex',
  username: 'Alex',
  email: 'alex@demo.pulsechat.dev',
  avatarColor: '#0D9488',
  isDemo: true,
};

const MAYA: MessageSenderDTO = {
  id: 'u-maya',
  username: 'Maya',
  avatarColor: '#2563EB',
};

const GENERAL: RoomDTO = {
  id: 'r1',
  name: 'General',
  slug: 'general',
  description: 'General chat',
  isDefault: true,
  onlineCount: 2,
  lastMessageAt: null,
  createdAt: '2026-12-09T00:00:00.000Z',
};

function makeClientMsg(index: number, sender: MessageSenderDTO = MAYA): ClientMessage {
  const id = String(index).padStart(24, '0');
  const createdAt = new Date(Date.parse('2026-12-10T10:00:00.000Z') + index * 1000).toISOString();
  return {
    id,
    roomId: 'r1',
    clientMessageId: `cid-${index}`,
    sender,
    content: `Message ${index}`,
    createdAt,
    cursor: `${createdAt}|${id}`,
    status: 'sent',
  };
}

function setScrollGeometry(
  el: HTMLElement,
  geometry: { scrollHeight: number; clientHeight: number; scrollTop: number }
) {
  let currentScrollHeight = geometry.scrollHeight;
  let currentClientHeight = geometry.clientHeight;
  let currentScrollTop = geometry.scrollTop;

  Object.defineProperty(el, 'scrollHeight', {
    configurable: true,
    get: () => currentScrollHeight,
    set: (v: number) => {
      currentScrollHeight = v;
    },
  });
  Object.defineProperty(el, 'clientHeight', {
    configurable: true,
    get: () => currentClientHeight,
    set: (v: number) => {
      currentClientHeight = v;
    },
  });
  Object.defineProperty(el, 'scrollTop', {
    configurable: true,
    get: () => currentScrollTop,
    set: (v: number) => {
      currentScrollTop = v;
    },
  });

  return {
    setScrollHeight: (v: number) => {
      currentScrollHeight = v;
    },
    setScrollTop: (v: number) => {
      currentScrollTop = v;
    },
  };
}

describe('Task 9: MessageList pagination controls, scroll-anchor restore & smart auto-scroll', () => {
  const originalLoadOlder = useChatStore.getState().loadOlderMessages;

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: ALEX,
      token: 'jwt-alex',
      status: 'authenticated',
      authBanner: null,
    });
    useChatStore.getState().reset();
    useChatStore.setState({
      rooms: [GENERAL],
      activeRoomId: 'r1',
      loadOlderMessages: originalLoadOlder,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it('shows "Load older messages" pill ONLY when hasMoreOlder is true and triggers loadOlderMessages on click or debounced top scroll', async () => {
    vi.useFakeTimers();
    const loadOlderSpy = vi.fn().mockResolvedValue(undefined);
    const m1 = makeClientMsg(1);

    useChatStore.setState({
      loadOlderMessages: loadOlderSpy,
      messagesByRoom: {
        r1: {
          items: [m1],
          oldestCursor: m1.cursor,
          newestCursor: m1.cursor,
          hasMoreOlder: false,
          loadingInitial: false,
          loadingOlder: false,
          error: null,
          initialized: true,
        },
      },
    });

    render(<MessageList />);
    expect(screen.queryByRole('button', { name: /load older messages/i })).not.toBeInTheDocument();

    act(() => {
      useChatStore.setState((s) => ({
        messagesByRoom: {
          ...s.messagesByRoom,
          r1: { ...s.messagesByRoom['r1'], hasMoreOlder: true },
        },
      }));
    });

    const loadButton = screen.getByRole('button', { name: /load older messages/i });
    expect(loadButton).toBeInTheDocument();
    expect(loadButton).toBeEnabled();

    fireEvent.click(loadButton);
    expect(loadOlderSpy).toHaveBeenCalledTimes(1);
    expect(loadOlderSpy).toHaveBeenCalledWith('r1');

    // Scroll within 40px of top triggers debounced loadOlderMessages
    const log = screen.getByRole('log');
    setScrollGeometry(log, { scrollHeight: 800, clientHeight: 400, scrollTop: 35 });
    fireEvent.scroll(log);
    expect(loadOlderSpy).toHaveBeenCalledTimes(1); // debounced, not immediate

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(loadOlderSpy).toHaveBeenCalledTimes(2);
    expect(loadOlderSpy).toHaveBeenLastCalledWith('r1');
  });

  it('displays inline Loader2 spinner (animate-spin), disables button, and blocks repeat triggers while loadingOlder is true', async () => {
    vi.useFakeTimers();
    const loadOlderSpy = vi.fn().mockResolvedValue(undefined);
    const m1 = makeClientMsg(1);

    useChatStore.setState({
      loadOlderMessages: loadOlderSpy,
      messagesByRoom: {
        r1: {
          items: [m1],
          oldestCursor: m1.cursor,
          newestCursor: m1.cursor,
          hasMoreOlder: true,
          loadingInitial: false,
          loadingOlder: true,
          error: null,
          initialized: true,
        },
      },
    });

    render(<MessageList />);
    const loadButton = screen.getByRole('button', { name: /load older messages/i });
    expect(loadButton).toBeDisabled();

    const spinner = loadButton.querySelector('svg.animate-spin');
    expect(spinner).not.toBeNull();

    fireEvent.click(loadButton);
    const log = screen.getByRole('log');
    setScrollGeometry(log, { scrollHeight: 800, clientHeight: 400, scrollTop: 10 });
    fireEvent.scroll(log);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(loadOlderSpy).not.toHaveBeenCalled();
  });

  it('restores scrollTop = newScrollHeight - prevScrollHeight + prevScrollTop after prepending older messages', () => {
    const m4 = makeClientMsg(4);
    const m5 = makeClientMsg(5);
    const m1 = makeClientMsg(1);
    const m2 = makeClientMsg(2);
    const m3 = makeClientMsg(3);

    let resolveOlder!: () => void;
    const loadOlderSpy = vi.fn(
      () =>
        new Promise<void>((res) => {
          resolveOlder = res;
        })
    );

    useChatStore.setState({
      loadOlderMessages: loadOlderSpy,
      messagesByRoom: {
        r1: {
          items: [m4, m5],
          oldestCursor: m4.cursor,
          newestCursor: m5.cursor,
          hasMoreOlder: true,
          loadingInitial: false,
          loadingOlder: false,
          error: null,
          initialized: true,
        },
      },
    });

    render(<MessageList />);
    const log = screen.getByRole('log');
    const geo = setScrollGeometry(log, { scrollHeight: 800, clientHeight: 400, scrollTop: 30 });

    // Trigger loadOlderMessages (captures prevScrollHeight=800, prevScrollTop=30)
    fireEvent.click(screen.getByRole('button', { name: /load older messages/i }));
    expect(loadOlderSpy).toHaveBeenCalledTimes(1);

    // Simulate prepended older DOM height (newScrollHeight = 1300) and store update
    geo.setScrollHeight(1300);
    act(() => {
      useChatStore.setState((s) => ({
        messagesByRoom: {
          ...s.messagesByRoom,
          r1: {
            ...s.messagesByRoom['r1'],
            items: [m1, m2, m3, m4, m5],
            oldestCursor: m1.cursor,
            hasMoreOlder: false,
            loadingOlder: false,
          },
        },
      }));
      resolveOlder();
    });

    expect(log.scrollTop).toBe(530); // 1300 - 800 + 30
  });

  it('auto-scrolls on incoming message when within 120px of bottom (measured before DOM commit) and hides pill', () => {
    const m1 = makeClientMsg(1, MAYA);
    const m2 = makeClientMsg(2, MAYA);
    const m3 = makeClientMsg(3, MAYA);

    useChatStore.setState({
      messagesByRoom: {
        r1: {
          items: [m1, m2],
          oldestCursor: m1.cursor,
          newestCursor: m2.cursor,
          hasMoreOlder: false,
          loadingInitial: false,
          loadingOlder: false,
          error: null,
          initialized: true,
        },
      },
    });

    render(<MessageList />);
    const log = screen.getByRole('log');

    // Dynamic scrollHeight simulates a 250px tall incoming message committing into DOM
    // Before commit (2 messages): scrollHeight = 1000, scrollTop = 420, clientHeight = 500 -> distance = 80 <= 120
    // After commit (3 messages): scrollHeight = 1250 (post-commit distance would be 330 > 120!)
    let currentScrollTop = 420;
    Object.defineProperty(log, 'clientHeight', { configurable: true, get: () => 500 });
    Object.defineProperty(log, 'scrollHeight', {
      configurable: true,
      get: () => (log.textContent?.includes('Message 3') ? 1250 : 1000),
    });
    Object.defineProperty(log, 'scrollTop', {
      configurable: true,
      get: () => currentScrollTop,
      set: (v: number) => {
        currentScrollTop = v;
      },
    });

    act(() => {
      useChatStore.setState((s) => ({
        messagesByRoom: {
          ...s.messagesByRoom,
          r1: {
            ...s.messagesByRoom['r1'],
            items: [m1, m2, m3],
            newestCursor: m3.cursor,
          },
        },
      }));
    });

    expect(log.scrollTop).toBe(1250);
    expect(screen.queryByRole('button', { name: /new messages/i })).not.toBeInTheDocument();
  });

  it('auto-scrolls when currentUser sends a message even if scrolled up > 120px', () => {
    const m1 = makeClientMsg(1, MAYA);
    const m2 = makeClientMsg(2, MAYA);
    const m3Own = makeClientMsg(3, {
      id: ALEX.id,
      username: ALEX.username,
      avatarColor: ALEX.avatarColor,
    });

    useChatStore.setState({
      messagesByRoom: {
        r1: {
          items: [m1, m2],
          oldestCursor: m1.cursor,
          newestCursor: m2.cursor,
          hasMoreOlder: false,
          loadingInitial: false,
          loadingOlder: false,
          error: null,
          initialized: true,
        },
      },
    });

    render(<MessageList />);
    const log = screen.getByRole('log');
    setScrollGeometry(log, { scrollHeight: 1000, clientHeight: 400, scrollTop: 100 }); // 500px from bottom

    act(() => {
      useChatStore.setState((s) => ({
        messagesByRoom: {
          ...s.messagesByRoom,
          r1: {
            ...s.messagesByRoom['r1'],
            items: [m1, m2, m3Own],
            newestCursor: m3Own.cursor,
          },
        },
      }));
    });

    expect(log.scrollTop).toBe(1000);
    expect(screen.queryByRole('button', { name: /new messages/i })).not.toBeInTheDocument();
  });

  it('holds scrollTop steady and shows locked-palette "New messages ↓" pill when scrolled up > 120px, clears on click (scrollTo/fallback) or manual scroll back to bottom', () => {
    const m1 = makeClientMsg(1, MAYA);
    const m2 = makeClientMsg(2, MAYA);
    const m3 = makeClientMsg(3, MAYA);
    const m4 = makeClientMsg(4, MAYA);
    const m5 = makeClientMsg(5, MAYA);

    useChatStore.setState({
      messagesByRoom: {
        r1: {
          items: [m1, m2],
          oldestCursor: m1.cursor,
          newestCursor: m2.cursor,
          hasMoreOlder: false,
          loadingInitial: false,
          loadingOlder: false,
          error: null,
          initialized: true,
        },
      },
    });

    render(<MessageList />);
    const log = screen.getByRole('log');
    const geo = setScrollGeometry(log, { scrollHeight: 1000, clientHeight: 400, scrollTop: 100 });

    // Incoming message from Maya while scrolled up 500px
    act(() => {
      useChatStore.setState((s) => ({
        messagesByRoom: {
          ...s.messagesByRoom,
          r1: {
            ...s.messagesByRoom['r1'],
            items: [m1, m2, m3],
            newestCursor: m3.cursor,
          },
        },
      }));
    });

    expect(log.scrollTop).toBe(100);
    const pill = screen.getByRole('button', { name: /new messages ↓/i });
    expect(pill).toBeInTheDocument();
    expect(pill.className).toContain('bg-[#0D6B63]');
    expect(pill.className).toContain('hover:bg-[#0F766E]');
    expect(pill.className).toContain('text-[#FFFFFF]');
    expect(pill.className).toContain('focus-visible:outline-[#2DD4BF]');

    // Clicking pill calls scrollTo({ top: scrollHeight, behavior: 'smooth' }) when present and hides pill
    const scrollToSpy = vi.fn();
    log.scrollTo = scrollToSpy;
    fireEvent.click(pill);
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 1000, behavior: 'smooth' });
    expect(screen.queryByRole('button', { name: /new messages ↓/i })).not.toBeInTheDocument();

    // Fallback when scrollTo is unavailable: sets scrollTop = scrollHeight
    Object.defineProperty(log, 'scrollTo', { configurable: true, value: undefined });
    act(() => {
      useChatStore.setState((s) => ({
        messagesByRoom: {
          ...s.messagesByRoom,
          r1: {
            ...s.messagesByRoom['r1'],
            items: [m1, m2, m3, m4],
            newestCursor: m4.cursor,
          },
        },
      }));
    });
    const pill2 = screen.getByRole('button', { name: /new messages ↓/i });
    fireEvent.click(pill2);
    expect(log.scrollTop).toBe(1000);
    expect(screen.queryByRole('button', { name: /new messages ↓/i })).not.toBeInTheDocument();

    // Scrolling manually back within 120px of bottom clears the pill
    geo.setScrollTop(100);
    act(() => {
      useChatStore.setState((s) => ({
        messagesByRoom: {
          ...s.messagesByRoom,
          r1: {
            ...s.messagesByRoom['r1'],
            items: [m1, m2, m3, m4, m5],
            newestCursor: m5.cursor,
          },
        },
      }));
    });
    expect(screen.getByRole('button', { name: /new messages ↓/i })).toBeInTheDocument();

    geo.setScrollTop(500); // distance = 1000 - 500 - 400 = 100 <= 120
    fireEvent.scroll(log);
    expect(screen.queryByRole('button', { name: /new messages ↓/i })).not.toBeInTheDocument();
  });
});
