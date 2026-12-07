import { LogOut, MessageSquare } from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';

export function ChatPage() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#0B0F17] p-4 text-[#F8FAFC]">
      <div className="w-full max-w-md rounded-xl border border-[#263147] bg-[#111827] p-6">
        <div className="mb-4 flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-[#2DD4BF]" strokeWidth={1.75} aria-hidden="true" />
          <span className="text-base font-semibold text-[#F8FAFC]">PulseChat</span>
        </div>

        <h1 className="text-xl font-semibold tracking-tight text-[#F8FAFC]">
          Signed in as {user?.username}
        </h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Your authenticated session is active in this tab.
        </p>

        <div className="mt-6">
          <button
            type="button"
            onClick={() => logout()}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#263147] bg-[#1A2234] px-4 py-2 text-sm font-medium text-[#F8FAFC] transition-colors hover:bg-[#232E45] hover:text-[#F87171] focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 md:min-h-[40px]"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </main>
  );
}
