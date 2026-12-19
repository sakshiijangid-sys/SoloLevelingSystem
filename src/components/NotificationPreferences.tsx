import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  limit,
  query,
} from 'firebase/firestore';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Loader2,
  Mail,
  Send,
  AlertCircle,
  Clock,
  Globe,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../firebase';
import { notificationSettingsWrite } from '../lib/firestoreSchemas';
import {
  isWebPushSupported,
  subscribeDeviceToWebPush,
  unsubscribeDeviceFromWebPush,
} from '../lib/pushNotifications';

interface NotificationConfig {
  webPushConfigured: boolean;
  vapidPublicKey: string | null;
  emailConfigured: boolean;
  emailSenderWarning?: string | null;
  adminConfigured?: boolean;
  cronConfigured?: boolean;
}

const LEAD_OPTIONS = [
  { value: 0, label: 'At task time' },
  { value: 5, label: '5 min before' },
  { value: 15, label: '15 min before' },
  { value: 30, label: '30 min before' },
];

export default function NotificationPreferences() {
  const { user } = useAuth();
  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  const [emailEnabled, setEmailEnabled] = useState(false);
  const [webPushEnabled, setWebPushEnabled] = useState(false);
  const [timezone, setTimezone] = useState(detectedTz);
  const [leadMinutes, setLeadMinutes] = useState(0);
  const [deviceCount, setDeviceCount] = useState(0);

  const [config, setConfig] = useState<NotificationConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const pushSupported = isWebPushSupported();
  const browserPermission = typeof Notification !== 'undefined' ? Notification.permission : 'default';

  useEffect(() => {
    if (!user) return;
    const prefRef = doc(db, 'users', user.uid, 'notificationSettings', 'preferences');
    const unsubPrefs = onSnapshot(prefRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setEmailEnabled(Boolean(data.emailEnabled));
        setWebPushEnabled(Boolean(data.webPushEnabled));
        if (typeof data.timezone === 'string' && data.timezone) setTimezone(data.timezone);
        if (typeof data.leadMinutes === 'number') setLeadMinutes(data.leadMinutes);
      }
    }, () => {});

    const subsQuery = query(collection(db, 'users', user.uid, 'pushSubscriptions'), limit(10));
    const unsubSubs = onSnapshot(subsQuery, (snap) => {
      setDeviceCount(snap.size);
    }, () => {});

    return () => {
      unsubPrefs();
      unsubSubs();
    };
  }, [user?.uid]);

  useEffect(() => {
    if (!user || !user.emailVerified) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/notifications/config', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as NotificationConfig;
        if (!cancelled) setConfig(data);
      } catch {
        // Leave config null if backend endpoint is unavailable
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.uid, user?.emailVerified]);

  if (!user) return null;

  const savePrefs = async (next: {
    emailEnabled?: boolean;
    webPushEnabled?: boolean;
    timezone?: string;
    leadMinutes?: number;
  }, successText: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const payload = {
        userId: user.uid,
        emailEnabled: next.emailEnabled ?? emailEnabled,
        webPushEnabled: next.webPushEnabled ?? webPushEnabled,
        timezone: (next.timezone ?? timezone).trim() || detectedTz,
        leadMinutes: next.leadMinutes ?? leadMinutes,
        updatedAt: serverTimestamp(),
      };
      await setDoc(
        doc(db, 'users', user.uid, 'notificationSettings', 'preferences'),
        notificationSettingsWrite.parse(payload)
      );
      setFeedback({ type: 'success', text: successText });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not save reminder preferences.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleWebPush = async () => {
    setFeedback(null);
    if (!webPushEnabled) {
      if (!pushSupported) {
        setFeedback({ type: 'error', text: 'Your current browser does not support Web Push notifications.' });
        return;
      }
      if (!config?.webPushConfigured || !config.vapidPublicKey) {
        setFeedback({
          type: 'error',
          text: 'Background Web Push needs VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY configured on the server.',
        });
        return;
      }
      setBusy(true);
      try {
        await subscribeDeviceToWebPush(user.uid, config.vapidPublicKey);
        await savePrefs({ webPushEnabled: true }, 'Web Push enabled for this device.');
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Could not enable Web Push notifications.',
        });
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      await unsubscribeDeviceFromWebPush(user.uid);
      await savePrefs({ webPushEnabled: false }, 'Web Push disabled for this device.');
    } catch {
      setFeedback({ type: 'error', text: 'Could not disable Web Push notifications.' });
      setBusy(false);
    }
  };

  const handleTest = async (channel: 'webpush' | 'email') => {
    setBusy(true);
    setFeedback(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/notifications/test', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ channel }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Test reminder failed.');
      }
      if (channel === 'email') {
        if (data?.results?.email?.delivered) {
          setFeedback({ type: 'success', text: `Test reminder email sent to ${user.email}.` });
        } else {
          setFeedback({ type: 'error', text: data?.results?.email?.error || 'Email delivery failed.' });
        }
      } else {
        if ((data?.results?.webPush?.delivered || 0) > 0) {
          setFeedback({ type: 'success', text: 'Test Web Push notification sent to your subscribed device.' });
        } else {
          setFeedback({ type: 'error', text: data?.results?.webPush?.error || 'Web Push delivery failed.' });
        }
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not send test reminder.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 sm:p-6 space-y-5">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center shrink-0">
          <Bell className="w-5 h-5 text-purple-600 dark:text-purple-400" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">
            Reminders: Web Push &amp; Email
          </h2>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Receive scheduled quest reminders via browser push alerts and email even when the website is closed.
          </p>
        </div>
      </div>

      {!user.emailVerified && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-300 text-xs sm:text-sm">
          Verify your email above to enable background email reminders and Web Push delivery.
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-xs sm:text-sm ${
            feedback.type === 'error'
              ? 'bg-red-500/10 border-red-500/25 text-red-700 dark:text-red-300'
              : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
          )}
          <span className="flex-1 min-w-0">{feedback.text}</span>
        </div>
      )}

      <fieldset disabled={busy || !user.emailVerified} className="space-y-4 disabled:opacity-60">
        <legend className="sr-only">Notification channels and timing</legend>

        {/* Web Push Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800">
          <div className="space-y-1 min-w-0">
            <p className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2">
              {webPushEnabled ? <Bell className="w-4 h-4 text-purple-500" /> : <BellOff className="w-4 h-4 text-gray-400" />}
              Browser Web Push
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {deviceCount > 0
                ? `${deviceCount} device${deviceCount === 1 ? '' : 's'} subscribed`
                : 'No devices subscribed yet'}
              {' · '}
              Permission: {browserPermission}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleWebPush}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                webPushEnabled
                  ? 'border border-gray-300 dark:border-zinc-700 hover:bg-white dark:hover:bg-zinc-800 text-gray-800 dark:text-gray-200'
                  : 'bg-purple-600 hover:bg-purple-700 text-white'
              }`}
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin inline mr-1" /> : null}
              {webPushEnabled ? 'Disable Push' : 'Enable Push'}
            </button>
            <button
              type="button"
              onClick={() => handleTest('webpush')}
              className="min-h-[40px] px-3 py-2 rounded-lg border border-gray-300 dark:border-zinc-700 hover:bg-white dark:hover:bg-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Test
            </button>
          </div>
        </div>

        {/* Email Reminder Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800">
          <div className="space-y-1 min-w-0">
            <p className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2">
              <Mail className="w-4 h-4 text-blue-500" />
              Email Reminders
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 break-all">
              Sent to {user.email} at your set time with the quest and task name, even when the site is closed
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => savePrefs({ emailEnabled: !emailEnabled }, !emailEnabled ? 'Email reminders enabled.' : 'Email reminders paused.')}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                emailEnabled
                  ? 'border border-gray-300 dark:border-zinc-700 hover:bg-white dark:hover:bg-zinc-800 text-gray-800 dark:text-gray-200'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              }`}
            >
              {emailEnabled ? 'Disable Email' : 'Enable Email'}
            </button>
            <button
              type="button"
              onClick={() => handleTest('email')}
              className="min-h-[40px] px-3 py-2 rounded-lg border border-gray-300 dark:border-zinc-700 hover:bg-white dark:hover:bg-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Test
            </button>
          </div>
        </div>

        {/* Timing & Timezone Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <label className="space-y-1.5">
            <span className="flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-gray-400">
              <Clock className="w-3.5 h-3.5" />
              When to notify
            </span>
            <select
              value={leadMinutes}
              onChange={(e) => {
                const value = Number(e.target.value);
                setLeadMinutes(value);
                void savePrefs({ leadMinutes: value }, 'Reminder timing updated.');
              }}
              className="w-full min-h-[44px] rounded-xl border border-gray-300 dark:border-zinc-700 bg-white dark:bg-black px-3 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
            >
              {LEAD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-gray-400">
              <Globe className="w-3.5 h-3.5" />
              Timezone
            </span>
            <input
              type="text"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              onBlur={() => {
                if (timezone.trim()) {
                  void savePrefs({ timezone: timezone.trim() }, 'Timezone updated.');
                }
              }}
              placeholder="Asia/Kolkata"
              className="w-full min-h-[44px] rounded-xl border border-gray-300 dark:border-zinc-700 bg-white dark:bg-black px-3 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </label>
        </div>

        {config && (!config.webPushConfigured || !config.emailConfigured || config.emailSenderWarning || config.adminConfigured === false || config.cronConfigured === false) && (
          <div className="p-3.5 rounded-xl bg-gray-100 dark:bg-zinc-900/70 border border-gray-200 dark:border-zinc-800 text-xs text-gray-600 dark:text-gray-400 leading-relaxed space-y-1.5">
            <p className="font-semibold text-gray-800 dark:text-gray-200">Server setup required for automated background delivery:</p>
            {!config.emailConfigured && (
              <p>Add <code className="font-mono">RESEND_API_KEY</code> and <code className="font-mono">REMINDER_FROM_EMAIL</code> in your host environment variables.</p>
            )}
            {config.emailSenderWarning && (
              <p className="text-amber-700 dark:text-amber-300 font-medium">{config.emailSenderWarning}</p>
            )}
            {config.adminConfigured === false && (
              <p>Add <code className="font-mono">FIREBASE_SERVICE_ACCOUNT_JSON</code> on your server so the scheduler can read due tasks while browsers are closed.</p>
            )}
            {config.cronConfigured === false && (
              <p>Add <code className="font-mono">CRON_SECRET</code> (at least 16 characters) and run a scheduler calling <code className="font-mono">/api/notifications/dispatch</code> with <code className="font-mono">Authorization: Bearer CRON_SECRET</code>.</p>
            )}
            {!config.webPushConfigured && (
              <p>For Web Push alerts, add <code className="font-mono">VAPID_PUBLIC_KEY</code>, <code className="font-mono">VAPID_PRIVATE_KEY</code>, and <code className="font-mono">VAPID_SUBJECT</code>.</p>
            )}
          </div>
        )}
      </fieldset>
    </section>
  );
}
