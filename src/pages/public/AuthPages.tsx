import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, KeyRound, Lock, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { PublicShell } from '../../components/PublicShell.tsx';
import { useApp } from '../../context/AppContext.tsx';
import {
  type MultiFactorResolver,
  formatMfaError,
  isMultiFactorAuthRequiredError,
  resolveMultiFactorError,
} from '../../lib/firebase.ts';

function GoogleButton({
  onClick,
  loading,
  label = 'Continue with Google',
}: {
  onClick: () => void;
  loading: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="w-full flex items-center justify-center gap-3 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 transition-colors disabled:opacity-60"
    >
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
        />
      </svg>
      <span>{label}</span>
    </button>
  );
}

export function LoginPage() {
  const {
    user,
    authReady,
    loginWithEmail,
    loginWithGoogle,
    completeMfaLogin,
    requestPasswordReset,
    error,
    clearError,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = (location.state as { from?: string } | null)?.from || '/app/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [mfaResolver, setMfaResolver] = useState<MultiFactorResolver | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (authReady && user && !submitting) {
    return <Navigate to={user.role === 'admin' ? '/admin' : redirectTarget} replace />;
  }

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    clearError();
    setLocalError(null);
    setSubmitting(true);
    try {
      const signedIn = await loginWithEmail(email.trim(), password);
      navigate(signedIn.role === 'admin' ? '/admin' : redirectTarget, { replace: true });
    } catch (err) {
      if (isMultiFactorAuthRequiredError(err)) {
        setMfaResolver(resolveMultiFactorError(err));
        setMfaCode('');
      } else {
        setLocalError(err instanceof Error ? err.message : 'Unable to sign in.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleLogin() {
    clearError();
    setLocalError(null);
    setSubmitting(true);
    try {
      const signedIn = await loginWithGoogle();
      navigate(signedIn.role === 'admin' ? '/admin' : redirectTarget, { replace: true });
    } catch (err) {
      if (isMultiFactorAuthRequiredError(err)) {
        setMfaResolver(resolveMultiFactorError(err));
        setMfaCode('');
      } else {
        setLocalError(err instanceof Error ? err.message : 'Google Sign-In failed.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMfaVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaResolver) return;
    clearError();
    setLocalError(null);
    setSubmitting(true);
    try {
      const signedIn = await completeMfaLogin(mfaResolver, mfaCode);
      setMfaResolver(null);
      navigate(signedIn.role === 'admin' ? '/admin' : redirectTarget, { replace: true });
    } catch (err) {
      setLocalError(formatMfaError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    clearError();
    setLocalError(null);
    setResetMessage(null);
    setSubmitting(true);
    try {
      await requestPasswordReset(resetEmail.trim());
      setResetMessage('Password reset instructions have been sent to your email address.');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to send reset email.');
    } finally {
      setSubmitting(false);
    }
  }

  const displayError = localError || error;

  return (
    <PublicShell>
      <div className="max-w-md mx-auto px-4 py-14">
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700">
              Student Sign In
            </p>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              {mfaResolver
                ? 'Two-Step Verification'
                : resetMode
                  ? 'Reset your password'
                  : 'Welcome back to SkillMirror'}
            </h1>
            <p className="text-sm text-slate-600">
              {mfaResolver
                ? 'Enter the 6-digit verification code from your authenticator app to complete sign-in.'
                : resetMode
                  ? 'Enter your registered email to receive a Firebase password reset link.'
                  : 'Access your skills inventory, career matches, and study roadmap.'}
            </p>
          </div>

          {displayError && (
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
              <span>{displayError}</span>
            </div>
          )}

          {resetMessage && (
            <div className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-teal-700" />
              <span>{resetMessage}</span>
            </div>
          )}

          {mfaResolver ? (
            <form onSubmit={handleMfaVerify} className="space-y-4">
              <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-indigo-700 shrink-0" />
                <span>
                  Enrolled factor: <strong>{mfaResolver.hints[0]?.displayName || 'Authenticator App'}</strong>
                </span>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="mfa-totp-code" className="block text-xs font-semibold text-slate-700">
                  6-Digit Authenticator Code
                </label>
                <input
                  id="mfa-totp-code"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  autoFocus
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-center font-mono text-lg tracking-[0.35em] focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={submitting || mfaCode.length !== 6}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-60"
                >
                  {submitting ? 'Verifying...' : 'Verify & Sign In'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMfaResolver(null);
                    setMfaCode('');
                    setLocalError(null);
                  }}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : !resetMode ? (
            <>
              <GoogleButton onClick={handleGoogleLogin} loading={submitting} />

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="shrink mx-3 text-xs text-slate-400 font-medium">
                  or sign in with email
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <form onSubmit={handleEmailLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="student@mitaoe.ac.in"
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetMode(true);
                        setResetEmail(email);
                        setLocalError(null);
                        clearError();
                      }}
                      className="text-xs font-semibold text-indigo-700 hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-password"
                      type="password"
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:border-indigo-600"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
            </>
          ) : (
            <form onSubmit={handleReset} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="reset-email" className="block text-xs font-semibold text-slate-700">
                  Registered Email Address
                </label>
                <input
                  id="reset-email"
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="student@mitaoe.ac.in"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors"
                >
                  {submitting ? 'Sending...' : 'Send Reset Link'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetMode(false);
                    setResetMessage(null);
                    setLocalError(null);
                  }}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Back
                </button>
              </div>
            </form>
          )}

          <p className="text-xs text-slate-600 text-center pt-2 border-t border-slate-100">
            New to SkillMirror?{' '}
            <Link to="/register" className="font-semibold text-indigo-700 hover:underline">
              Create a student account
            </Link>
          </p>
        </div>
      </div>
    </PublicShell>
  );
}

export function RegisterPage() {
  const { user, authReady, registerWithEmail, loginWithGoogle, error, clearError } = useApp();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [college, setCollege] = useState('MIT Academy of Engineering (MITAOE), Alandi, Pune');
  const [department, setDepartment] = useState('Computer Engineering');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (authReady && user && !submitting) {
    return <Navigate to={user.role === 'admin' ? '/admin' : '/app/onboarding'} replace />;
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    clearError();
    setLocalError(null);
    if (fullName.trim().length < 2) {
      setLocalError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (password.length < 8) {
      setLocalError('Password must be at least 8 characters long.');
      return;
    }
    setSubmitting(true);
    try {
      await registerWithEmail({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        college: college.trim(),
        department: department.trim(),
      });
      navigate('/app/onboarding?autostart=1', { replace: true });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleRegister() {
    clearError();
    setLocalError(null);
    setSubmitting(true);
    try {
      const signedIn = await loginWithGoogle();
      navigate(signedIn.role === 'admin' ? '/admin' : '/app/onboarding?autostart=1', { replace: true });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const displayError = localError || error;

  return (
    <PublicShell>
      <div className="max-w-lg mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
              Student Registration
            </p>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Create your SkillMirror account
            </h1>
            <p className="text-sm text-slate-600">
              No Google AI Studio account is required. Register with email/password or Google Sign-In.
            </p>
          </div>

          {displayError && (
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
              <span>{displayError}</span>
            </div>
          )}

          <GoogleButton
            onClick={handleGoogleRegister}
            loading={submitting}
            label="Register & Continue with Google"
          />

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200" />
            <span className="shrink mx-3 text-xs text-slate-400 font-medium">
              or register with email
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          <form onSubmit={handleRegister} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="reg-name" className="block text-xs font-semibold text-slate-700">
                Full Name
              </label>
              <input
                id="reg-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Aarav Kulkarni"
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-700">
                Email Address
              </label>
              <input
                id="reg-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="aarav.kulkarni@mitaoe.ac.in"
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="reg-college" className="block text-xs font-semibold text-slate-700">
                  College / University
                </label>
                <input
                  id="reg-college"
                  type="text"
                  value={college}
                  onChange={(e) => setCollege(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-dept" className="block text-xs font-semibold text-slate-700">
                  Department / Branch
                </label>
                <input
                  id="reg-dept"
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reg-password" className="block text-xs font-semibold text-slate-700">
                Password (min. 8 characters)
              </label>
              <input
                id="reg-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a secure password"
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              <UserPlus className="w-4 h-4" />
              <span>{submitting ? 'Creating Account...' : 'Create Student Account'}</span>
            </button>
          </form>

          <p className="text-xs text-slate-500 leading-relaxed text-center">
            By registering, you agree to the{' '}
            <Link to="/terms" className="text-indigo-700 hover:underline">
              Terms & Conditions
            </Link>{' '}
            and{' '}
            <Link to="/privacy" className="text-indigo-700 hover:underline">
              Privacy Policy
            </Link>
            .
          </p>

          <p className="text-xs text-slate-600 text-center pt-2 border-t border-slate-100">
            Already registered?{' '}
            <Link to="/login" className="font-semibold text-indigo-700 hover:underline">
              Sign in here
            </Link>
          </p>
        </div>
      </div>
    </PublicShell>
  );
}

export function AdminLoginPage() {
  const { user, authReady, loginWithGoogle, loginWithEmail, completeMfaLogin, error, clearError } = useApp();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaResolver, setMfaResolver] = useState<MultiFactorResolver | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (authReady && user?.role === 'admin') {
    return <Navigate to="/admin" replace />;
  }

  async function handleGoogleAdmin() {
    clearError();
    setLocalError(null);
    setSubmitting(true);
    try {
      const signedIn = await loginWithGoogle();
      if (signedIn.role !== 'admin') {
        setLocalError(
          'Your account signed in as a student. Administrator access is restricted to verified owner-provisioned admin accounts.',
        );
        return;
      }
      navigate('/admin', { replace: true });
    } catch (err) {
      if (isMultiFactorAuthRequiredError(err)) {
        setMfaResolver(resolveMultiFactorError(err));
        setMfaCode('');
      } else {
        setLocalError(err instanceof Error ? err.message : 'Admin sign-in failed.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEmailAdmin(e: React.FormEvent) {
    e.preventDefault();
    clearError();
    setLocalError(null);
    setSubmitting(true);
    try {
      const signedIn = await loginWithEmail(email.trim(), password);
      if (signedIn.role !== 'admin') {
        setLocalError(
          'This account does not hold administrator privileges. Self-promotion to admin is disabled.',
        );
        return;
      }
      navigate('/admin', { replace: true });
    } catch (err) {
      if (isMultiFactorAuthRequiredError(err)) {
        setMfaResolver(resolveMultiFactorError(err));
        setMfaCode('');
      } else {
        setLocalError(err instanceof Error ? err.message : 'Admin sign-in failed.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdminMfaVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaResolver) return;
    clearError();
    setLocalError(null);
    setSubmitting(true);
    try {
      const signedIn = await completeMfaLogin(mfaResolver, mfaCode);
      setMfaResolver(null);
      if (signedIn.role !== 'admin') {
        setLocalError('This account does not hold administrator privileges.');
        return;
      }
      navigate('/admin', { replace: true });
    } catch (err) {
      setLocalError(formatMfaError(err));
    } finally {
      setSubmitting(false);
    }
  }

  const displayError = localError || error;

  return (
    <PublicShell>
      <div className="max-w-md mx-auto px-4 py-14">
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0f1b33] text-teal-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-widest text-indigo-700">
                Restricted Portal
              </p>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                {mfaResolver ? 'Admin Two-Step Verification' : 'Administrator Sign In'}
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                Catalog editing and role administration are enforced via Firestore Security Rules for verified administrator accounts only.
              </p>
            </div>
          </div>

          {user && user.role !== 'admin' && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs">
              Currently signed in as <strong>{user.email}</strong> (Student role). Only verified owner-provisioned administrators can open <code className="font-mono">/admin</code>.
            </div>
          )}

          {displayError && (
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
              <span>{displayError}</span>
            </div>
          )}

          {mfaResolver ? (
            <form onSubmit={handleAdminMfaVerify} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="admin-mfa-code" className="block text-xs font-semibold text-slate-700">
                  6-Digit Authenticator Code
                </label>
                <input
                  id="admin-mfa-code"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  autoFocus
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-center font-mono text-lg tracking-[0.35em]"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={submitting || mfaCode.length !== 6}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-[#0f1b33] hover:bg-[#172747] text-white text-sm font-semibold disabled:opacity-60"
                >
                  {submitting ? 'Verifying...' : 'Verify & Open Admin Portal'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMfaResolver(null);
                    setMfaCode('');
                  }}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <>
              <GoogleButton
                onClick={handleGoogleAdmin}
                loading={submitting}
                label="Sign in with Verified Admin Google Account"
              />

              <form onSubmit={handleEmailAdmin} className="space-y-3 pt-2 border-t border-slate-100">
                <div className="space-y-1">
                  <label htmlFor="admin-email" className="block text-xs font-semibold text-slate-700">
                    Admin Email
                  </label>
                  <input
                    id="admin-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="admin-pass" className="block text-xs font-semibold text-slate-700">
                    Password
                  </label>
                  <input
                    id="admin-pass"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#0f1b33] hover:bg-[#172747] text-white text-sm font-semibold transition-colors"
                >
                  {submitting ? 'Verifying...' : 'Sign In to Admin Portal'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </PublicShell>
  );
}
