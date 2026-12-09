import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MessageComposer } from './MessageComposer';
import { useChatStore } from '../../stores/useChatStore';
import { useSocketStore } from '../../stores/useSocketStore';
import type { RoomDTO } from '../../types/contracts';

const generalRoom: RoomDTO = {
  id: 'r1',
  name: 'General',
  slug: 'general',
  description: '',
  isDefault: true,
  onlineCount: 1,
  lastMessageAt: null,
  createdAt: '2026-12-09T00:00:00.000Z',
};

describe('Task 8: MessageComposer keyboard, IME, counter & offline interactivity', () => {
  const sendMessageSpy = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    useSocketStore.getState().reset();
    useChatStore.getState().reset();
    useChatStore.setState({
      rooms: [generalRoom],
      activeRoomId: 'r1',
      sendMessage: sendMessageSpy,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('submits on Enter, clears textarea, and resets height; ignores Enter during IME composition', async () => {
    const user = userEvent.setup();
    render(<MessageComposer />);

    const textarea = screen.getByRole('textbox');
    await user.type(textarea, 'Hello world');

    // Simulate IME composition start -> Enter should NOT submit
    fireEvent.compositionStart(textarea);
    fireEvent.keyDown(textarea, { key: 'Enter', code: 'Enter' });
    expect(sendMessageSpy).not.toHaveBeenCalled();

    // End composition -> Enter submits
    fireEvent.compositionEnd(textarea);
    fireEvent.keyDown(textarea, { key: 'Enter', code: 'Enter' });
    expect(sendMessageSpy).toHaveBeenCalledTimes(1);
    expect(sendMessageSpy).toHaveBeenCalledWith('Hello world');
    expect(textarea).toHaveValue('');
    expect(textarea.style.height).toBe('auto');

    // Also ignores keyDown with nativeEvent.isComposing === true
    await user.type(textarea, '日本語');
    fireEvent.keyDown(textarea, { key: 'Enter', isComposing: true });
    expect(sendMessageSpy).toHaveBeenCalledTimes(1);
  });

  it('inserts a newline on Shift+Enter without submitting', async () => {
    const user = userEvent.setup();
    render(<MessageComposer />);

    const textarea = screen.getByRole('textbox');
    await user.type(textarea, 'Line 1{Shift>}{Enter}{/Shift}Line 2');

    expect(sendMessageSpy).not.toHaveBeenCalled();
    expect(textarea).toHaveValue('Line 1\nLine 2');
  });

  it('shows character counter only at >= 1600 chars, turns #F87171 and disables Send above 2000 chars or when blank/no room', () => {
    render(<MessageComposer />);
    const textarea = screen.getByRole('textbox');
    const sendButton = screen.getByRole('button', { name: /send message/i });

    // Blank disables Send
    expect(sendButton).toBeDisabled();

    // Below 1600: counter hidden, Send enabled
    fireEvent.change(textarea, { target: { value: 'a'.repeat(1599) } });
    expect(screen.queryByText(/\/ 2000/)).not.toBeInTheDocument();
    expect(sendButton).toBeEnabled();

    // At 1600: counter visible with tabular-nums
    fireEvent.change(textarea, { target: { value: 'a'.repeat(1600) } });
    const counter1600 = screen.getByText('1600 / 2000');
    expect(counter1600).toBeInTheDocument();
    expect(counter1600.className).toContain('tabular-nums');
    expect(sendButton).toBeEnabled();

    // Above 2000: counter turns #F87171 and disables Send
    fireEvent.change(textarea, { target: { value: 'a'.repeat(2001) } });
    const counter2001 = screen.getByText('2001 / 2000');
    expect(counter2001.className).toContain('#F87171');
    expect(sendButton).toBeDisabled();
    fireEvent.keyDown(textarea, { key: 'Enter', code: 'Enter' });
    expect(sendMessageSpy).not.toHaveBeenCalled();

    // No active room disables Send even with valid text
    fireEvent.change(textarea, { target: { value: 'Valid' } });
    expect(sendButton).toBeEnabled();
    act(() => {
      useChatStore.setState({ activeRoomId: null });
    });
    expect(sendButton).toBeDisabled();
  });

  it('remains interactive when socket status is disconnected so offline short-circuit works', async () => {
    useSocketStore.getState().setStatus('disconnected', 'io client disconnect');
    const user = userEvent.setup();
    render(<MessageComposer />);

    const textarea = screen.getByRole('textbox');
    const sendButton = screen.getByRole('button', { name: /send message/i });

    expect(textarea).toBeEnabled();
    await user.type(textarea, 'Offline send');
    expect(sendButton).toBeEnabled();

    await user.click(sendButton);
    expect(sendMessageSpy).toHaveBeenCalledWith('Offline send');
  });
});
