import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2, MessageSquare } from 'lucide-react';
import { ApiError, subscribeColdStart } from '../lib/api';
import { useAuthStore, type DemoAccount } from '../stores/useAuthStore';

const SHOW_DEMO_LOGIN = import.meta.env.VITE_ENABLE_DEMO_LOGIN !== 'false';

export function LoginPage() {
  const navigate = useNavigate();
  const login = useAuthStore((s) => s.login);
  const demoLogin = useAuthStore((s) => s.demoLogin);
  const authBanner = useAuthStore((s) => s.authBanner);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<'form' | DemoAccount | null>(null);
  const [coldStart, setColdStart] = useState(false);

  useEffect(() => {
    return subscribeColdStart(setColdStart);
  }, []);

  const isBusy = submitting !== null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const nextErrors: Record<string, string> = {};
    if (!email.trim()) {
      nextErrors.email = 'Email is required.';
    }
    if (!password) {
      nextErrors.password = 'Password is required.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting('form');
    try {
      await login({ email: email.trim(), password });
      navigate('/chat', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.details) {
          const mapped: Record<string, string> = {};
          for (const [key, messages] of Object.entries(err.details)) {
            if (messages[0]) {
              mapped[key] = messages[0];
            }
          }
          if (Object.keys(mapped).length > 0) {
            setFieldErrors(mapped);
          }
        }
        setFormError(err.message);
      } else {
        setFormError('Unable to sign in right now. Please try again.');
      }
    } finally {
      setSubmitting(null);
    }
  }

  async function handleDemoLogin(account: DemoAccount) {
    setFormError(null);
    setFieldErrors({});
    setSubmitting(account);
    try {
      await demoLogin(account);
      navigate('/chat', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
      } else {
        setFormError('Unable to sign in to demo account. Please try again.');
      }
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#0B0F17] p-4 text-[#F8FAFC]">
      <div className="w-full max-w-md rounded-xl border border-[#263147] bg-[#111827] p-6">
        <div className="mb-5 flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-[#2DD4BF]" strokeWidth={1.75} aria-hidden="true" />
          <span className="text-base font-semibold text-[#F8FAFC]">PulseChat</span>
        </div>

        <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">Sign in</h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Enter your credentials to join the workspace.
        </p>

        {authBanner && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-lg border border-[#F87171]/30 bg-[#F87171]/12 px-3 py-2.5 text-xs font-medium text-[#F87171]"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>{authBanner}</span>
          </div>
        )}

        {coldStart && (
          <div
            role="status"
            className="mt-4 flex items-center gap-2 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/12 px-3 py-2 text-xs font-medium text-[#F59E0B]"
          >
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={2} aria-hidden="true" />
            <span>Waking up server (free-tier cold start, ~15–30s)...</span>
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-lg border border-[#F87171]/30 bg-[#F87171]/12 px-3 py-2.5 text-xs font-medium text-[#F87171]"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-sm font-medium text-[#94A3B8]">
              Email
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              disabled={isBusy}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={fieldErrors.email ? 'true' : undefined}
              aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
              placeholder="you@example.com"
              className={`w-full rounded-lg border bg-[#1A2234] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#8B9BB4] transition-colors focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 disabled:opacity-50 ${
                fieldErrors.email ? 'border-[#F87171]' : 'border-[#263147]'
              }`}
            />
            {fieldErrors.email && (
              <p id="login-email-error" role="alert" className="mt-1 text-xs text-[#F87171]">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="login-password" className="mb-1.5 block text-sm font-medium text-[#94A3B8]">
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              disabled={isBusy}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={fieldErrors.password ? 'true' : undefined}
              aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
              placeholder="Enter your password"
              className={`w-full rounded-lg border bg-[#1A2234] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#8B9BB4] transition-colors focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 disabled:opacity-50 ${
                fieldErrors.password ? 'border-[#F87171]' : 'border-[#263147]'
              }`}
            />
            {fieldErrors.password && (
              <p id="login-password-error" role="alert" className="mt-1 text-xs text-[#F87171]">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isBusy}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#0D6B63] px-4 py-2 text-sm font-medium text-[#FFFFFF] transition-colors hover:bg-[#0F766E] active:opacity-90 focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 disabled:opacity-50 md:min-h-[40px]"
          >
            {submitting === 'form' && (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{submitting === 'form' ? 'Signing in...' : 'Sign in'}</span>
          </button>
        </form>

        {SHOW_DEMO_LOGIN && (
          <section className="mt-5 border-t border-[#263147] pt-4" aria-label="Quick Demo Sign In">
            <p className="mb-3 text-xs font-medium text-[#94A3B8]">Quick Demo (Multi-Tab Ready)</p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleDemoLogin('alex')}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#263147] bg-[#1A2234] px-3 py-2 text-sm font-medium text-[#F8FAFC] transition-colors hover:bg-[#232E45] focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 disabled:opacity-50 md:min-h-[40px]"
              >
                {submitting === 'alex' ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <span
                    aria-hidden="true"
                    className="inline-flex h-6 w-6 shrink-0 select-none items-center justify-center rounded-full bg-[#0D9488] text-[11px] font-semibold text-[#0B0F17] ring-1 ring-white/10"
                  >
                    A
                  </span>
                )}
                <span>Sign in as Alex</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleDemoLogin('maya')}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#263147] bg-[#1A2234] px-3 py-2 text-sm font-medium text-[#F8FAFC] transition-colors hover:bg-[#232E45] focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 disabled:opacity-50 md:min-h-[40px]"
              >
                {submitting === 'maya' ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <span
                    aria-hidden="true"
                    className="inline-flex h-6 w-6 shrink-0 select-none items-center justify-center rounded-full bg-[#2563EB] text-[11px] font-semibold text-[#FFFFFF] ring-1 ring-white/10"
                  >
                    M
                  </span>
                )}
                <span>Sign in as Maya</span>
              </button>
            </div>
          </section>
        )}

        <p className="mt-5 text-center text-sm text-[#94A3B8]">
          Need an account?{' '}
          <Link
            to="/register"
            className="rounded-sm font-medium text-[#2DD4BF] hover:underline focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2"
          >
            Create account
          </Link>
        </p>
      </div>
    </main>
  );
}
