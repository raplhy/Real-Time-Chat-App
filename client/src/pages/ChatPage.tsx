import { useEffect, useRef, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { Sidebar } from '../components/layout/Sidebar';
import { ChatHeader } from '../components/chat/ChatHeader';
import { MessageList } from '../components/chat/MessageList';
import { CreateRoomModal } from '../components/rooms/CreateRoomModal';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';

export function ChatPage() {
  const logout = useAuthStore((s) => s.logout);
  const [modalOpen, setModalOpen] = useState(false);
  const newRoomRef = useRef<HTMLButtonElement>(null);
  const hasActiveRoom = useChatStore((s) => s.activeRoomId !== null);

  useEffect(() => {
    void useChatStore.getState().fetchRooms();
  }, []);

  const handleLogout = () => {
    useChatStore.getState().reset();
    logout();
  };

  return (
    <div className="flex h-dvh overflow-hidden bg-[#0B0F17] text-[#F8FAFC]">
      <Sidebar
        onNewRoom={() => setModalOpen(true)}
        onLogout={handleLogout}
        newRoomButtonRef={newRoomRef}
      />
      <main className="flex min-w-0 flex-1 flex-col bg-[#0B0F17]">
        <ChatHeader />
        {hasActiveRoom ? (
          <MessageList />
        ) : (
          <div className="flex flex-1 items-center justify-center text-[#8B9BB4]">
            <MessageSquare className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
            <span className="sr-only">Select a room</span>
          </div>
        )}
      </main>
      <CreateRoomModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        triggerRef={newRoomRef}
      />
    </div>
  );
}
