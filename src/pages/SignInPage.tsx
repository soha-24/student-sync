import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, GraduationCap, Info, Lock, Mail, ShieldCheck, X } from 'lucide-react';
import { apiFetch, setStoredToken } from '../lib/api';
import type { Role, UserAccount } from '../types';

interface SignInPageProps {
  onSuccess: (user: UserAccount) => void;
  sessionNotice?: string | null;
}

const DEMO_EMAILS: Record<Role, string> = {
  admin: 'p.kapoor@schoolsync.edu',
  teacher: 'm.vance@schoolsync.edu',
  parent: 'j.lin@schoolsync-family.org',
};

export function SignInPage({ onSuccess, sessionNotice }: SignInPageProps) {
  const [selectedRole, setSelectedRole] = useState<Role>('admin');
  const [email, setEmail] = useState<string>(DEMO_EMAILS.admin);
  const [password, setPassword] = useState<string>('schoolsync2026');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [resetSubmitting, setResetSubmitting] = useState(false);

  function handleRoleSelect(role: Role) {
    setSelectedRole(role);
    setEmail(DEMO_EMAILS[role]);
    setPassword('schoolsync2026');
    setError(null);
  }

  async function handleSignIn(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: UserAccount; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setStoredToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePasswordReset(e: FormEvent) {
    e.preventDefault();
    setResetSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-request', {
        method: 'POST',
        body: JSON.stringify({ email: resetEmail }),
      });
      setResetMessage(res.message);
    } catch (err) {
      setResetMessage(err instanceof Error ? err.message : 'Unable to process reset request.');
    } finally {
      setResetSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col justify-between px-gutter-lg py-gutter-xl sm:px-gutter-xl bg-light-surface text-light-on-surface">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-gutter-md">
          <div className="w-9 h-9 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <p className="font-headline text-title-md font-semibold text-light-on-surface">
              School Sync
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Student Attendance &amp; Monitoring
            </p>
          </div>
        </div>
        <span className="hidden sm:inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm font-semibold text-light-on-surface-variant">
          <ShieldCheck className="w-4 h-4 text-light-secondary" aria-hidden="true" />
          <span>School Portal</span>
        </span>
      </header>

      <main className="w-full max-w-md mx-auto my-section">
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-xl">
          <header className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-lg font-bold text-light-on-surface text-balance">
              Sign in to your account
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
              Enter your school-issued credentials to open your Admin, Teacher, or Parent panel.
            </p>
          </header>

          {sessionNotice && (
            <div
              role="status"
              className="rounded bg-late-container text-on-late-container px-gutter-md py-gutter-sm font-body text-body-sm"
            >
              {sessionNotice}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded bg-absent-container text-on-absent-container px-gutter-md py-gutter-sm font-body text-body-sm"
            >
              {error}
            </div>
          )}

          <form className="flex flex-col gap-gutter-lg" onSubmit={handleSignIn}>
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                Demo role
              </span>
              <div
                className="grid grid-cols-3 gap-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-low p-gutter-xs"
                role="group"
                aria-label="Select demo role"
              >
                {(['admin', 'teacher', 'parent'] as Role[]).map((role) => {
                  const active = selectedRole === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => handleRoleSelect(role)}
                      className={`py-gutter-xs rounded-sm font-label text-label-sm font-semibold capitalize transition-colors duration-100 ${
                        active
                          ? 'bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {role}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm font-semibold text-light-on-surface">
                Email address
              </span>
              <div className="relative flex items-center">
                <Mail
                  aria-hidden="true"
                  className="w-[18px] h-[18px] text-light-outline absolute left-gutter-md pointer-events-none"
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  placeholder="name@schoolsync.edu"
                  inputMode="email"
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest pl-10 pr-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none transition-colors duration-100"
                />
              </div>
            </label>

            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="password-input"
                  className="font-label text-label-sm font-semibold text-light-on-surface"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setResetEmail(email);
                    setResetMessage(null);
                    setResetOpen(true);
                  }}
                  className="font-label text-label-sm font-semibold text-light-primary hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative flex items-center">
                <Lock
                  aria-hidden="true"
                  className="w-[18px] h-[18px] text-light-outline absolute left-gutter-md pointer-events-none"
                />
                <input
                  id="password-input"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest pl-10 pr-10 py-gutter-sm font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none transition-colors duration-100"
                />
                <button
                  type="button"
                  aria-label="Toggle password visibility"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-gutter-sm text-light-outline hover:text-light-on-surface p-gutter-xs rounded"
                >
                  {showPassword ? (
                    <EyeOff className="w-[18px] h-[18px]" aria-hidden="true" />
                  ) : (
                    <Eye className="w-[18px] h-[18px]" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md rounded bg-light-primary text-light-on-primary font-label text-label-lg font-semibold hover:bg-light-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-colors duration-100 disabled:opacity-60"
            >
              <span>{submitting ? 'Signing in…' : 'Sign in'}</span>
            </button>
          </form>

          <footer className="pt-gutter-md border-t border-light-surface-container flex items-start gap-gutter-sm">
            <Info className="w-[18px] h-[18px] text-light-secondary shrink-0 mt-0.5" aria-hidden="true" />
            <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
              Public registration is disabled. Accounts for teachers and parents are provisioned by the School Sync administrator.
            </p>
          </footer>
        </article>
      </main>

      <footer className="max-w-5xl w-full mx-auto flex flex-wrap items-center justify-between gap-gutter-sm text-light-on-surface-variant">
        <p className="font-body text-body-sm">School Sync · Academic Year 2026–2027</p>
        <p className="font-mono text-mono-md tabular-nums">America/Los_Angeles (PST)</p>
      </footer>

      {/* Password Reset Modal */}
      {resetOpen && (
        <div
          className="fixed inset-0 z-50 bg-light-inverse-surface/40 flex items-center justify-center p-gutter-lg"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-title"
        >
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md max-w-md w-full p-gutter-xl flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between">
              <h2 id="reset-title" className="font-headline text-headline-md font-semibold text-light-on-surface">
                Reset password
              </h2>
              <button
                type="button"
                onClick={() => setResetOpen(false)}
                aria-label="Close modal"
                className="p-gutter-xs rounded text-light-outline hover:text-light-on-surface"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </header>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Enter your school-provisioned email to receive a single-use, time-limited reset link.
            </p>
            <form className="flex flex-col gap-gutter-md" onSubmit={handlePasswordReset}>
              <input
                type="email"
                required
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="name@schoolsync.edu"
                className="rounded border border-light-outline-variant px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
              />
              {resetMessage && (
                <div className="rounded bg-present-container text-on-present-container px-gutter-md py-gutter-sm font-body text-body-sm">
                  {resetMessage}
                </div>
              )}
              <div className="flex justify-end gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setResetOpen(false)}
                  className="px-gutter-lg py-gutter-sm rounded border border-light-outline-variant font-label text-label-lg font-semibold text-light-on-surface hover:bg-light-surface-container-low"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={resetSubmitting}
                  className="px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg font-semibold hover:bg-light-primary-container disabled:opacity-60"
                >
                  {resetSubmitting ? 'Sending…' : 'Send reset link'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
