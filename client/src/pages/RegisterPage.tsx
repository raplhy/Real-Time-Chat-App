import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2, MessageSquare } from 'lucide-react';
import { ApiError, subscribeColdStart } from '../lib/api';
import { useAuthStore } from '../stores/useAuthStore';

const USERNAME_PATTERN = /^[a-zA-Z0-9_-]+$/;

export function RegisterPage() {
  const navigate = useNavigate();
  const register = useAuthStore((s) => s.register);

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [coldStart, setColdStart] = useState(false);

  useEffect(() => {
    return subscribeColdStart(setColdStart);
  }, []);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const trimmedUsername = username.trim();
    const trimmedEmail = email.trim();
    const nextErrors: Record<string, string> = {};

    if (trimmedUsername.length < 3 || trimmedUsername.length > 24) {
      nextErrors.username = 'Username must be 3–24 characters.';
    } else if (!USERNAME_PATTERN.test(trimmedUsername)) {
      nextErrors.username = 'Use letters, numbers, underscores, or hyphens only.';
    }

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (password.length < 8 || password.length > 72) {
      nextErrors.password = 'Password must be 8–72 characters.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await register({ username: trimmedUsername, email: trimmedEmail, password });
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
        setFormError('Unable to create account right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#0B0F17] p-4 text-[#F8FAFC]">
      <div className="w-full max-w-md rounded-xl border border-[#263147] bg-[#111827] p-6">
        <div className="mb-5 flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-[#2DD4BF]" strokeWidth={1.75} aria-hidden="true" />
          <span className="text-base font-semibold text-[#F8FAFC]">PulseChat</span>
        </div>

        <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">Create account</h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Pick a username to join public channels in real time.
        </p>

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
            <label htmlFor="register-username" className="mb-1.5 block text-sm font-medium text-[#94A3B8]">
              Username
            </label>
            <input
              id="register-username"
              name="username"
              type="text"
              autoComplete="username"
              required
              disabled={submitting}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              aria-invalid={fieldErrors.username ? 'true' : undefined}
              aria-describedby={fieldErrors.username ? 'register-username-error' : 'register-username-hint'}
              placeholder="Jane_Dev"
              className={`w-full rounded-lg border bg-[#1A2234] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#8B9BB4] transition-colors focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 disabled:opacity-50 ${
                fieldErrors.username ? 'border-[#F87171]' : 'border-[#263147]'
              }`}
            />
            {fieldErrors.username ? (
              <p id="register-username-error" role="alert" className="mt-1 text-xs text-[#F87171]">
                {fieldErrors.username}
              </p>
            ) : (
              <p id="register-username-hint" className="mt-1 text-xs text-[#8B9BB4]">
                3–24 characters: letters, numbers, underscores, or hyphens.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="register-email" className="mb-1.5 block text-sm font-medium text-[#94A3B8]">
              Email
            </label>
            <input
              id="register-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              disabled={submitting}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={fieldErrors.email ? 'true' : undefined}
              aria-describedby={fieldErrors.email ? 'register-email-error' : undefined}
              placeholder="you@example.com"
              className={`w-full rounded-lg border bg-[#1A2234] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#8B9BB4] transition-colors focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 disabled:opacity-50 ${
                fieldErrors.email ? 'border-[#F87171]' : 'border-[#263147]'
              }`}
            />
            {fieldErrors.email && (
              <p id="register-email-error" role="alert" className="mt-1 text-xs text-[#F87171]">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="register-password" className="mb-1.5 block text-sm font-medium text-[#94A3B8]">
              Password
            </label>
            <input
              id="register-password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              disabled={submitting}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={fieldErrors.password ? 'true' : undefined}
              aria-describedby={fieldErrors.password ? 'register-password-error' : 'register-password-hint'}
              placeholder="At least 8 characters"
              className={`w-full rounded-lg border bg-[#1A2234] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#8B9BB4] transition-colors focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 disabled:opacity-50 ${
                fieldErrors.password ? 'border-[#F87171]' : 'border-[#263147]'
              }`}
            />
            {fieldErrors.password ? (
              <p id="register-password-error" role="alert" className="mt-1 text-xs text-[#F87171]">
                {fieldErrors.password}
              </p>
            ) : (
              <p id="register-password-hint" className="mt-1 text-xs text-[#8B9BB4]">
                8–72 characters.
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#0D6B63] px-4 py-2 text-sm font-medium text-[#FFFFFF] transition-colors hover:bg-[#0F766E] active:opacity-90 focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2 disabled:opacity-50 md:min-h-[40px]"
          >
            {submitting && (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{submitting ? 'Creating account...' : 'Create account'}</span>
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-[#94A3B8]">
          Already have an account?{' '}
          <Link
            to="/login"
            className="rounded-sm font-medium text-[#2DD4BF] hover:underline focus-visible:outline-2 focus-visible:outline-[#2DD4BF] focus-visible:outline-offset-2"
          >
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
