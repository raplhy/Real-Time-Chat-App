import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2, MessageSquare } from 'lucide-react';
import { ChatPage } from './pages/ChatPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { useAuthStore } from './stores/useAuthStore';

export function App() {
  const status = useAuthStore((s) => s.status);
  const hydrate = useAuthStore((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  if (status === 'idle' || status === 'hydrating') {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#0B0F17] p-4 text-[#F8FAFC]">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-[#2DD4BF]" strokeWidth={1.75} aria-hidden="true" />
          <span className="text-base font-semibold text-[#F8FAFC]">PulseChat</span>
        </div>
        <div role="status" className="flex items-center gap-2 text-xs text-[#94A3B8]">
          <Loader2 className="h-4 w-4 animate-spin text-[#2DD4BF]" strokeWidth={1.75} aria-hidden="true" />
          <span>Restoring session...</span>
        </div>
      </main>
    );
  }

  const isAuthenticated = status === 'authenticated';

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={isAuthenticated ? <Navigate to="/chat" replace /> : <LoginPage />}
        />
        <Route
          path="/register"
          element={isAuthenticated ? <Navigate to="/chat" replace /> : <RegisterPage />}
        />
        <Route
          path="/chat"
          element={isAuthenticated ? <ChatPage /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/"
          element={<Navigate to={isAuthenticated ? '/chat' : '/login'} replace />}
        />
        <Route
          path="*"
          element={<Navigate to={isAuthenticated ? '/chat' : '/login'} replace />}
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
