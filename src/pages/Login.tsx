import { useState, useEffect, ReactNode, FormEvent } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  getMultiFactorResolver,
  TotpMultiFactorGenerator,
  type MultiFactorError,
  type MultiFactorResolver,
} from 'firebase/auth';
import { useAuth, peekAuthReturnPath, consumeAuthReturnPath } from '../contexts/AuthContext';
import { auth } from '../firebase';
import {
  Loader2,
  Eye,
  EyeOff,
  Mail,
  Lock,
  User as UserIcon,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  KeyRound,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

type AuthMode = 'signin' | 'signup' | 'reset' | 'mfa';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface PasswordStrength {
  score: number;
  label: string;
  barClass: string;
  textClass: string;
}

function getPasswordStrength(value: string): PasswordStrength {
  if (!value) {
    return { score: 0, label: '', barClass: 'bg-gray-200 dark:bg-zinc-800', textClass: 'text-gray-500' };
  }
  let score = 0;
  if (value.length >= 6) score += 1;
  if (value.length >= 10) score += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
  if (/\d/.test(value) || /[^A-Za-z0-9]/.test(value)) score += 1;

  if (score <= 1) {
    return { score: 1, label: 'Weak', barClass: 'bg-rose-500', textClass: 'text-rose-600 dark:text-rose-400' };
  }
  if (score === 2) {
    return { score: 2, label: 'Fair', barClass: 'bg-amber-500', textClass: 'text-amber-600 dark:text-amber-400' };
  }
  if (score === 3) {
    return { score: 3, label: 'Good', barClass: 'bg-blue-500', textClass: 'text-blue-600 dark:text-blue-400' };
  }
  return { score: 4, label: 'Strong', barClass: 'bg-emerald-500', textClass: 'text-emerald-600 dark:text-emerald-400' };
}

export default function Login() {
  const {
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    user,
    loading: authLoading,
    verifying,
    authError,
    clearAuthError,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [mfaResolver, setMfaResolver] = useState<MultiFactorResolver | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localError, setLocalError] = useState<ReactNode | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const navigate = useNavigate();
  const location = useLocation();

  const savedReturnPath = peekAuthReturnPath();
  const rawFrom = location.state?.from?.pathname || savedReturnPath || '/';
  const from = rawFrom === '/login' ? '/' : rawFrom;

  const strength = getPasswordStrength(password);

  useEffect(() => {
    if (!authLoading && user) {
      const consumedPath = consumeAuthReturnPath();
      const rawTarget = location.state?.from?.pathname || consumedPath || '/';
      const target = rawTarget === '/login' ? '/' : rawTarget;
      navigate(target, { replace: true });
    }
  }, [authLoading, user, navigate, location.state]);

  useEffect(() => {
    if (!cooldownUntil) {
      setCooldownSeconds(0);
      return;
    }
    const update = () => {
      const remaining = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownSeconds(remaining);
      if (remaining === 0) setCooldownUntil(0);
    };
    update();
    const timer = window.setInterval(update, 500);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  useEffect(() => {
    if (!authError) return;
    if (authError.includes('auth/unauthorized-domain')) {
      setLocalError(
        <div className="text-left space-y-1.5">
          <p className="font-bold">Domain Unauthorized</p>
          <p className="text-xs leading-relaxed">
            Add this hostname under Firebase Console &gt; Authentication &gt; Settings &gt; Authorized domains:
          </p>
          <code className="block bg-black/10 dark:bg-black/40 px-2.5 py-1.5 rounded font-mono text-[11px] break-all">
            {window.location.hostname}
          </code>
        </div>
      );
    } else {
      setLocalError(authError);
    }
  }, [authError]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setLocalError(null);
    setStatusMessage(null);
    clearAuthError();
    if (nextMode !== 'mfa') {
      setMfaResolver(null);
      setMfaCode('');
    }
  };

  const isVerifying = authLoading || verifying || Boolean(user);

  const mapFirebaseAuthError = (err: unknown): ReactNode => {
    const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
    const msg = typeof err === 'object' && err !== null && 'message' in err ? String((err as { message?: unknown }).message) : '';

    switch (code) {
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/user-disabled':
        return 'This account has been disabled. Contact support if you believe this is an error.';
      case 'auth/user-not-found':
      case 'auth/wrong-password':
      case 'auth/invalid-credential':
        return 'Incorrect email or password. Double-check your credentials or create a new account.';
      case 'auth/email-already-in-use':
        return 'An account already exists with this email. Switch to Sign In or reset your password.';
      case 'auth/weak-password':
        return 'Password is too weak. Choose at least 6 characters with a mix of letters and numbers.';
      case 'auth/too-many-requests':
        return 'Too many attempts from this device. Wait a moment before trying again.';
      case 'auth/network-request-failed':
        return 'Network error while reaching authentication servers. Check your connection and retry.';
      case 'auth/invalid-verification-code':
        return 'Invalid 6-digit authenticator code. Check your app and try again.';
      case 'auth/operation-not-allowed':
        return (
          <div className="text-left space-y-1.5">
            <p className="font-bold">Email Sign-In Not Enabled Yet</p>
            <p className="text-xs leading-relaxed">
              Enable <b>Email/Password</b> under Firebase Console &gt; Authentication &gt; Sign-in method.
            </p>
          </div>
        );
      case 'auth/unauthorized-domain':
        return (
          <div className="text-left space-y-1.5">
            <p className="font-bold">Domain Unauthorized</p>
            <p className="text-xs leading-relaxed">
              Add this hostname to Firebase Console &gt; Authentication &gt; Settings &gt; Authorized domains:
            </p>
            <code className="block bg-black/10 dark:bg-black/40 px-2.5 py-1.5 rounded font-mono text-[11px] break-all">
              {window.location.hostname}
            </code>
          </div>
        );
      default:
        return code ? `${code}: ${msg || 'Authentication failed.'}` : (msg || 'Authentication failed. Please try again.');
    }
  };

  const handleMfaSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!mfaResolver) return;
    setLocalError(null);
    setStatusMessage(null);

    const cleanedCode = mfaCode.replace(/\D/g, '').slice(0, 6);
    if (cleanedCode.length !== 6) {
      setLocalError('Enter the 6-digit verification code from your authenticator app.');
      return;
    }

    const totpHint = mfaResolver.hints.find(
      (hint) => hint.factorId === TotpMultiFactorGenerator.FACTOR_ID
    );
    if (!totpHint) {
      setLocalError('No supported authenticator factor found for this account.');
      return;
    }

    setIsSubmitting(true);
    try {
      const assertion = TotpMultiFactorGenerator.assertionForSignIn(totpHint.uid, cleanedCode);
      await mfaResolver.resolveSignIn(assertion);
      setMfaResolver(null);
      setMfaCode('');
    } catch (err) {
      setLocalError(mapFirebaseAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEmailSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLocalError(null);
    setStatusMessage(null);
    clearAuthError();

    if (cooldownSeconds > 0) {
      setLocalError(`Please wait ${cooldownSeconds}s before trying again.`);
      return;
    }

    const trimmedEmail = email.trim();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    if (mode === 'reset') {
      setIsSubmitting(true);
      try {
        await sendPasswordReset(trimmedEmail);
        setStatusMessage(`Password reset instructions were sent to ${trimmedEmail}. Check your inbox and spam folder.`);
      } catch (err) {
        setLocalError(mapFirebaseAuthError(err));
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (mode === 'signup' && password.length < 6) {
      setLocalError('Password must be at least 6 characters long.');
      return;
    }

    if (!password) {
      setLocalError('Please enter your password.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'signup') {
        await signUpWithEmail(trimmedEmail, password, displayName, from);
      } else {
        await signInWithEmail(trimmedEmail, password, from);
      }
      setFailedAttempts(0);
      setCooldownUntil(0);
    } catch (err: unknown) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'auth/multi-factor-auth-required') {
        try {
          const resolver = getMultiFactorResolver(auth, err as MultiFactorError);
          setMfaResolver(resolver);
          setMfaCode('');
          setMode('mfa');
          setStatusMessage('Enter the 6-digit code from your authenticator app to finish signing in.');
          return;
        } catch (resolverErr) {
          setLocalError(mapFirebaseAuthError(resolverErr));
          return;
        }
      }

      const nextFailures = failedAttempts + 1;
      setFailedAttempts(nextFailures);
      if (nextFailures >= 3) {
        const delayMs = Math.min(30_000, 1000 * 2 ** (nextFailures - 3));
        setCooldownUntil(Date.now() + delayMs);
      }
      setLocalError(mapFirebaseAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white dark:bg-black text-gray-900 dark:text-white pt-20 sm:pt-24 pb-12 px-4 sm:px-6 lg:px-10 relative overflow-hidden transition-colors duration-300 flex items-center">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(147,51,234,0.12),transparent_55%)] pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_right,rgba(59,130,246,0.08),transparent_55%)] pointer-events-none" />

      <div className="max-w-md w-full mx-auto relative z-10">
        {/* Centered Auth Panel */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="w-full"
        >
          <div className="bg-white dark:bg-zinc-950 border border-gray-200 dark:border-zinc-800 rounded-2xl p-5 sm:p-8 shadow-sm space-y-6 transition-colors">
            <h1 className="text-base sm:text-lg font-heading text-center text-gray-900 dark:text-white leading-snug">
              Solo Leveling System
            </h1>
            {isVerifying ? (
              <div className="py-14 flex flex-col items-center justify-center text-center space-y-4">
                <Loader2 className="w-9 h-9 text-purple-600 dark:text-purple-400 animate-spin" />
                <div className="space-y-1">
                  <p className="text-lg font-semibold text-gray-900 dark:text-white">
                    Verifying your session...
                  </p>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    Syncing your account and opening your workspace.
                  </p>
                </div>
              </div>
            ) : (
              <>
                {mode === 'reset' || mode === 'mfa' ? (
                  <div className="flex items-start justify-between gap-4 pb-3 border-b border-gray-200 dark:border-zinc-800">
                    <div>
                      <h2 className="text-sm sm:text-base font-heading text-gray-900 dark:text-white flex items-center gap-2">
                        {mode === 'mfa' ? <ShieldCheck className="w-5 h-5 text-purple-600 dark:text-purple-400 shrink-0" /> : null}
                        <span>{mode === 'mfa' ? 'Two-Factor Check' : 'Reset Password'}</span>
                      </h2>
                      <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                        {mode === 'mfa'
                          ? 'Enter the 6-digit code from your authenticator app.'
                          : 'Enter your account email to receive a reset link.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => switchMode('signin')}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-purple-600 dark:text-purple-400 hover:underline whitespace-nowrap shrink-0 min-h-[44px] px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 rounded-lg cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      Back
                    </button>
                  </div>
                ) : (
                  <div
                    role="tablist"
                    aria-label="Authentication mode"
                    className="grid grid-cols-2 gap-1 p-1 bg-gray-100 dark:bg-zinc-900 rounded-xl border border-gray-200 dark:border-zinc-800"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'signin'}
                      onClick={() => switchMode('signin')}
                      className={`min-h-[44px] px-3 sm:px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 ${
                        mode === 'signin'
                          ? 'bg-white dark:bg-zinc-800 text-gray-900 dark:text-white shadow-xs'
                          : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'signup'}
                      onClick={() => switchMode('signup')}
                      className={`min-h-[44px] px-3 sm:px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 ${
                        mode === 'signup'
                          ? 'bg-white dark:bg-zinc-800 text-gray-900 dark:text-white shadow-xs'
                          : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                      }`}
                    >
                      Create Account
                    </button>
                  </div>
                )}

                <AnimatePresence mode="wait">
                  {localError && (
                    <motion.div
                      key="auth-error"
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      role="alert"
                      className="flex items-start gap-2.5 bg-red-500/10 border border-red-500/25 p-3.5 rounded-xl text-red-700 dark:text-red-300 text-xs sm:text-sm leading-relaxed"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                      <div className="flex-1 min-w-0">{localError}</div>
                    </motion.div>
                  )}

                  {statusMessage && (
                    <motion.div
                      key="auth-status"
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      role="status"
                      className="flex items-start gap-2.5 bg-emerald-500/10 border border-emerald-500/25 p-3.5 rounded-xl text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm leading-relaxed"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
                      <div className="flex-1 min-w-0">{statusMessage}</div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <AnimatePresence mode="wait">
                  {mode === 'mfa' ? (
                    <motion.form
                      key="mfa-form"
                      initial={{ opacity: 0, x: 10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -10 }}
                      transition={{ duration: 0.18 }}
                      onSubmit={handleMfaSubmit}
                      className="space-y-4"
                      noValidate
                    >
                      <div className="space-y-1.5">
                        <label
                          htmlFor="login-mfa-code"
                          className="block text-sm font-medium text-gray-700 dark:text-gray-300"
                        >
                          6-Digit Authenticator Code
                        </label>
                        <div className="relative">
                          <KeyRound className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="login-mfa-code"
                            name="mfaCode"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            required
                            value={mfaCode}
                            onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="123456"
                            disabled={isSubmitting}
                            className="w-full min-h-[48px] pl-10 pr-4 py-2.5 rounded-xl bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-zinc-500 text-base font-mono tracking-[0.28em] focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-colors"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={isSubmitting || mfaCode.length !== 6}
                        className="w-full min-h-[46px] bg-purple-600 hover:bg-purple-700 text-white px-6 py-3 rounded-xl font-semibold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-950"
                      >
                        {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>Verify &amp; Sign In</span>
                      </button>
                    </motion.form>
                  ) : (
                    <motion.form
                      key={mode}
                      initial={{ opacity: 0, x: 8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -8 }}
                      transition={{ duration: 0.18 }}
                      onSubmit={handleEmailSubmit}
                      className="space-y-4"
                      noValidate
                    >
                      {mode === 'signup' && (
                        <div className="space-y-1.5">
                          <label
                            htmlFor="login-display-name"
                            className="block text-sm font-medium text-gray-700 dark:text-gray-300"
                          >
                            Display Name
                          </label>
                          <div className="relative">
                            <UserIcon className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              id="login-display-name"
                              name="displayName"
                              type="text"
                              autoComplete="name"
                              maxLength={60}
                              value={displayName}
                              onChange={(e) => setDisplayName(e.target.value)}
                              placeholder="Your name"
                              disabled={isSubmitting}
                              className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-colors"
                            />
                          </div>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <label
                          htmlFor="login-email"
                          className="block text-sm font-medium text-gray-700 dark:text-gray-300"
                        >
                          Email Address
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="login-email"
                            name="email"
                            type="email"
                            autoComplete="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@example.com"
                            disabled={isSubmitting}
                            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-zinc-500 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-colors"
                          />
                        </div>
                      </div>

                      {mode !== 'reset' && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="login-password"
                              className="block text-sm font-medium text-gray-700 dark:text-gray-300"
                            >
                              Password
                            </label>
                            {mode === 'signin' && (
                              <button
                                type="button"
                                onClick={() => switchMode('reset')}
                                className="text-xs font-medium text-purple-600 dark:text-purple-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 rounded min-h-[32px] px-1"
                              >
                                Forgot password?
                              </button>
                            )}
                          </div>
                          <div className="relative">
                            <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              id="login-password"
                              name="password"
                              type={showPassword ? 'text' : 'password'}
                              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                              required
                              minLength={mode === 'signup' ? 6 : undefined}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder={mode === 'signup' ? 'Minimum 6 characters' : 'Enter your password'}
                              disabled={isSubmitting}
                              className="w-full min-h-[44px] pl-10 pr-12 py-2.5 rounded-xl bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-zinc-500 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-colors"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((prev) => !prev)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>

                          {mode === 'signup' && password.length > 0 && (
                            <div className="pt-1 space-y-1">
                              <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                                {[1, 2, 3, 4].map((level) => (
                                  <div
                                    key={level}
                                    className={`h-1.5 rounded-full transition-colors ${
                                      level <= strength.score
                                        ? strength.barClass
                                        : 'bg-gray-200 dark:bg-zinc-800'
                                    }`}
                                  />
                                ))}
                              </div>
                              <p className={`text-xs font-medium ${strength.textClass}`}>
                                Password strength: {strength.label}
                              </p>
                            </div>
                          )}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isSubmitting || cooldownSeconds > 0}
                        className="w-full min-h-[46px] bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white px-6 py-3 rounded-xl font-semibold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-950"
                      >
                        {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>
                          {cooldownSeconds > 0
                            ? `Retry in ${cooldownSeconds}s`
                            : mode === 'signin'
                              ? 'Sign In'
                              : mode === 'signup'
                                ? 'Create Account'
                                : 'Send Reset Link'}
                        </span>
                      </button>
                    </motion.form>
                  )}
                </AnimatePresence>

                <p className="text-xs text-center text-gray-500 dark:text-gray-400 leading-relaxed pt-2 border-t border-gray-100 dark:border-zinc-900">
                  Secured with email authentication and encrypted session persistence.
                </p>
              </>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
