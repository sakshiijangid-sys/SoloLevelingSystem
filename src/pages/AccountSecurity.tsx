import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  multiFactor,
  reload,
  signOut,
  TotpMultiFactorGenerator,
  type TotpSecret,
} from 'firebase/auth';
import { useAuth, formatVerificationError } from '../contexts/AuthContext';
import { auth } from '../firebase';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  ShieldCheck,
  AlertCircle,
  Check,
  Trash2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export default function AccountSecurity() {
  const { user, sendPasswordReset, resendVerificationEmail, refreshUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [secret, setSecret] = useState<TotpSecret>();
  const [totpCode, setTotpCode] = useState('');
  const [copiedKey, setCopiedKey] = useState(false);
  const [confirmSignOutAll, setConfirmSignOutAll] = useState(false);

  if (!user) return null;

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      if (success) setNotice({ type: 'success', text: success });
    } catch (error) {
      const code = error instanceof Error && 'code' in error ? String((error as { code?: unknown }).code) : null;
      const text =
        code === 'auth/requires-recent-login'
          ? 'Sign out and sign back in before changing your account security settings.'
          : formatVerificationError(error);
      setNotice({ type: 'error', text });
    } finally {
      setBusy(false);
    }
  }

  function enroll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!secret || !user) return;
    const cleaned = totpCode.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) {
      setNotice({ type: 'error', text: 'Enter a valid 6-digit code from your authenticator app.' });
      return;
    }
    void run(async () => {
      const assertion = TotpMultiFactorGenerator.assertionForEnrollment(secret, cleaned);
      await multiFactor(user).enroll(assertion, 'Authenticator app');
      setSecret(undefined);
      setTotpCode('');
    }, 'Authenticator app enabled.');
  }

  const handleCopyKey = async () => {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret.secretKey);
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      setNotice({ type: 'error', text: 'Copy failed. Please select and copy the key manually.' });
    }
  };

  const enrolledFactors = multiFactor(user).enrolledFactors;

  return (
    <main className="min-h-screen bg-white dark:bg-black text-gray-900 dark:text-white pt-24 sm:pt-28 pb-16 px-4 sm:px-6 transition-colors duration-300">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-gray-200 dark:border-zinc-800 pb-5">
          <div className="space-y-1.5">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-purple-600 dark:text-purple-400 hover:underline min-h-[32px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Dashboard
            </Link>
            <h1 className="text-xl sm:text-2xl font-heading text-gray-900 dark:text-white">
              Account Security
            </h1>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Manage your email credentials, verification status, two-factor authentication, and active sessions.
            </p>
          </div>
        </div>

        <AnimatePresence mode="wait">
          {notice && (
            <motion.div
              key={notice.text}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              role={notice.type === 'error' ? 'alert' : 'status'}
              className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-sm ${
                notice.type === 'error'
                  ? 'bg-red-500/10 border-red-500/25 text-red-700 dark:text-red-300'
                  : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {notice.type === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
              )}
              <span className="flex-1 min-w-0">{notice.text}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Email & Password Card */}
        <section className="rounded-2xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 sm:p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5 text-purple-600 dark:text-purple-400" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                Email &amp; Password
              </h2>
              <p className="text-sm font-mono text-gray-600 dark:text-gray-300 break-all">
                {user.email}
              </p>
              <p
                className={`text-xs font-medium inline-flex items-center gap-1.5 ${
                  user.emailVerified
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {user.emailVerified ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Email verified
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5" />
                    Verification required to unlock AI Oracle and 2FA
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 pt-2 border-t border-gray-100 dark:border-zinc-900">
            {!user.emailVerified && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(
                      async () => {
                        try {
                          await resendVerificationEmail();
                        } catch (err) {
                          if (err instanceof Error && err.message === 'ALREADY_VERIFIED') return;
                          throw err;
                        }
                      },
                      'Verification email requested. Check your Inbox, Spam, and Promotions folders.'
                    )
                  }
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  Send verification email
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await reload(user);
                      await refreshUser();
                      if (!auth.currentUser?.emailVerified) {
                        throw new Error('Your email is still unverified. Click the link in your inbox first.');
                      }
                    }, 'Email verified.')
                  }
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-gray-300 dark:border-zinc-700 hover:bg-gray-50 dark:hover:bg-zinc-900 text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Check verification
                </button>
              </>
            )}

            <button
              type="button"
              disabled={busy || !user.email}
              onClick={() =>
                run(
                  () => sendPasswordReset(user.email || ''),
                  `Password reset instructions sent to ${user.email}.`
                )
              }
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-gray-300 dark:border-zinc-700 hover:bg-gray-50 dark:hover:bg-zinc-900 text-sm font-semibold transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              Send password reset email
            </button>
          </div>
        </section>

        {/* Two-Factor Authentication Card */}
        <section className="rounded-2xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="text-base font-semibold text-gray-900 dark:text-white">
                Two-Factor Authentication
              </h2>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Add a 6-digit authenticator app code as a second step when signing in with your email.
              </p>
            </div>
          </div>

          <fieldset disabled={busy || !user.emailVerified} className="space-y-4 disabled:opacity-60">
            <legend className="sr-only">Two-factor authentication</legend>

            {enrolledFactors.map((factor) => (
              <div
                key={factor.uid}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="text-sm font-medium text-gray-900 dark:text-white">
                    {factor.displayName || 'Authenticator app'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => run(() => multiFactor(user).unenroll(factor), 'Authenticator removed.')}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Remove
                </button>
              </div>
            ))}

            {!secret && enrolledFactors.length === 0 && (
              <button
                type="button"
                onClick={() =>
                  run(async () => {
                    const session = await multiFactor(user).getSession();
                    setSecret(await TotpMultiFactorGenerator.generateSecret(session));
                  }, '')
                }
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-gray-900 dark:bg-white text-white dark:text-black hover:opacity-90 text-sm font-semibold transition-opacity cursor-pointer"
              >
                Set up authenticator app
              </button>
            )}

            {secret && (
              <form
                onSubmit={enroll}
                className="space-y-4 p-4 rounded-xl bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800"
              >
                <p className="text-sm text-gray-700 dark:text-gray-300">
                  Add this setup key to your authenticator app (such as Google Authenticator, 1Password, or Authy), then enter the 6-digit code it generates.
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <code className="flex-1 px-3 py-2.5 rounded-lg bg-white dark:bg-black border border-gray-200 dark:border-zinc-800 font-mono text-xs sm:text-sm break-all select-all">
                    {secret.secretKey}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyKey}
                    className="min-h-[44px] px-4 py-2 rounded-lg border border-gray-300 dark:border-zinc-700 hover:bg-white dark:hover:bg-zinc-800 text-sm font-medium inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                  >
                    {copiedKey ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                    {copiedKey ? 'Copied' : 'Copy key'}
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
                  <label className="flex-1 space-y-1.5">
                    <span className="block text-xs font-medium text-gray-600 dark:text-gray-400">
                      6-Digit Verification Code
                    </span>
                    <input
                      name="code"
                      required
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      autoComplete="one-time-code"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="w-full min-h-[44px] rounded-xl border border-gray-300 dark:border-zinc-700 bg-white dark:bg-black px-3.5 py-2 font-mono text-base tracking-[0.22em] focus:outline-none focus:ring-2 focus:ring-purple-500"
                    />
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="flex-1 sm:flex-none min-h-[44px] px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold transition-colors cursor-pointer"
                    >
                      Enable
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSecret(undefined);
                        setTotpCode('');
                      }}
                      className="flex-1 sm:flex-none min-h-[44px] px-4 py-2.5 rounded-xl border border-gray-300 dark:border-zinc-700 hover:bg-white dark:hover:bg-zinc-800 text-sm font-semibold transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </form>
            )}
          </fieldset>
        </section>

        {/* Session Control Card */}
        <section className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50/40 dark:bg-red-950/15 p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">
              Active Sessions
            </h2>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Sign out of every browser and device where your account is currently signed in.
            </p>
          </div>

          {confirmSignOutAll ? (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                disabled={busy || !user.emailVerified}
                onClick={() =>
                  run(async () => {
                    const token = await user.getIdToken();
                    const response = await fetch('/api/auth/revoke-sessions', {
                      method: 'POST',
                      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                      body: '{}',
                    });
                    if (!response.ok) throw new Error((await response.json()).error);
                    await signOut(auth);
                  }, 'All sessions revoked.')
                }
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <LogOut className="w-4 h-4" />
                Confirm sign out everywhere
              </button>
              <button
                type="button"
                onClick={() => setConfirmSignOutAll(false)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-gray-300 dark:border-zinc-700 hover:bg-white dark:hover:bg-zinc-900 text-sm font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy || !user.emailVerified}
              onClick={() => setConfirmSignOutAll(true)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-500/10 text-sm font-semibold transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign out on all devices
            </button>
          )}
        </section>
      </div>
    </main>
  );
}
