import express, { type Request, type Response } from 'express';
import crypto from 'crypto';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { configureProxy, referrerPolicy } from '../../backend/security';
import {
  firebaseAdminServices,
  getLocalDateAndMinutes,
  getVapidConfig,
  isEmailConfigured,
  sendReminderEmail,
  sendWebPush,
  type PushSubscriptionRecord,
} from '../../backend/notifications';

function isAuthorizedCron(req: Request): boolean {
  const secret = (process.env.CRON_SECRET || '').trim();
  if (!secret || secret.length < 16) return false;

  const header = req.get('Authorization') || '';
  const match = header.match(/^Bearer (\S+)$/i);
  const provided = match?.[1] || '';
  if (!provided) return false;

  const a = Buffer.from(secret);
  const b = Buffer.from(provided);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function handleDispatch(req: Request, res: Response) {
  if (!isAuthorizedCron(req)) {
    return res.status(401).json({ error: 'Unauthorized scheduler request.' });
  }

  const vapidConfigured = getVapidConfig().configured;
  const emailReady = isEmailConfigured();

  if (!vapidConfigured && !emailReady) {
    return res.status(503).json({
      error: 'Neither Web Push keys nor Email provider credentials are configured.',
    });
  }

  try {
    const { auth, db } = firebaseAdminServices();
    const appUrl = (process.env.APP_URL || 'https://solo-leveling-system-xi.vercel.app').replace(/\/$/, '');
    const now = new Date();

    const tasksSnap = await db
      .collectionGroup('dailyTasks')
      .where('completed', '==', false)
      .limit(500)
      .get();

    const settingsCache = new Map<string, {
      emailEnabled: boolean;
      webPushEnabled: boolean;
      timezone: string;
      leadMinutes: number;
    }>();
    const userEmailCache = new Map<string, string | null>();
    const subsCache = new Map<string, Array<{ ref: FirebaseFirestore.DocumentReference; data: PushSubscriptionRecord }>>();

    let checked = 0;
    let pushSent = 0;
    let emailSent = 0;

    for (const docSnap of tasksSnap.docs) {
      const task = docSnap.data() as {
        userId?: string;
        projectId?: string;
        projectName?: string;
        text?: string;
        date?: string;
        reminderTime?: string | null;
        completed?: boolean;
      };

      if (!task.userId || !task.reminderTime || !task.date || !task.text || task.completed) continue;
      if (!/^\d{2}:\d{2}$/.test(task.reminderTime)) continue;

      checked += 1;
      const uid = task.userId;

      if (!settingsCache.has(uid)) {
        const prefSnap = await db
          .collection('users')
          .doc(uid)
          .collection('notificationSettings')
          .doc('preferences')
          .get();
        const pref = prefSnap.exists ? prefSnap.data() : undefined;
        settingsCache.set(uid, {
          emailEnabled: Boolean(pref?.emailEnabled),
          webPushEnabled: Boolean(pref?.webPushEnabled),
          timezone: typeof pref?.timezone === 'string' && pref.timezone ? pref.timezone : 'UTC',
          leadMinutes: typeof pref?.leadMinutes === 'number' ? Math.max(0, Math.min(120, pref.leadMinutes)) : 0,
        });
      }

      const prefs = settingsCache.get(uid)!;
      if (!prefs.emailEnabled && !prefs.webPushEnabled) continue;

      const local = getLocalDateAndMinutes(prefs.timezone, now);
      if (task.date !== local.date) continue;

      const [hh, mm] = task.reminderTime.split(':').map(Number);
      const reminderMinutes = hh * 60 + mm;
      const notifyAtMinutes = reminderMinutes - prefs.leadMinutes;
      // Trigger within a 15-minute window starting at notifyAtMinutes
      if (local.minutes < notifyAtMinutes || local.minutes > notifyAtMinutes + 15) continue;

      const taskUrlPath = task.projectId ? `/project/${encodeURIComponent(task.projectId)}` : '/today';
      const title = task.projectName ? `Reminder: ${task.projectName}` : 'Solo Leveling System Reminder';
      const body = `${task.text} (${task.reminderTime})`;

      // 1. Web Push Delivery
      if (prefs.webPushEnabled && vapidConfigured) {
        const logId = `${docSnap.id}_${task.date}_push`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
        const logRef = db.collection('users').doc(uid).collection('notificationLogs').doc(logId);
        const logSnap = await logRef.get();
        if (!logSnap.exists) {
          if (!subsCache.has(uid)) {
            const subSnap = await db.collection('users').doc(uid).collection('pushSubscriptions').limit(10).get();
            subsCache.set(
              uid,
              subSnap.docs.map((d) => ({ ref: d.ref, data: d.data() as PushSubscriptionRecord }))
            );
          }
          const subs = subsCache.get(uid)!;
          let deliveredAny = false;
          for (const sub of subs) {
            const outcome = await sendWebPush(sub.data, {
              title,
              body,
              url: taskUrlPath,
              tag: `reminder-${docSnap.id}`,
            });
            if (outcome.sent) deliveredAny = true;
            else if (outcome.expired) {
              await sub.ref.delete().catch(() => {});
            }
          }
          if (deliveredAny) {
            pushSent += 1;
            await logRef.set({
              channel: 'webpush',
              taskId: docSnap.id,
              date: task.date,
              sentAt: new Date().toISOString(),
            });
          }
        }
      }

      // 2. Email Delivery
      if (prefs.emailEnabled && emailReady) {
        const logId = `${docSnap.id}_${task.date}_email`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
        const logRef = db.collection('users').doc(uid).collection('notificationLogs').doc(logId);
        const logSnap = await logRef.get();
        if (!logSnap.exists) {
          if (!userEmailCache.has(uid)) {
            try {
              const userRecord = await auth.getUser(uid);
              userEmailCache.set(uid, userRecord.emailVerified && userRecord.email ? userRecord.email : null);
            } catch {
              userEmailCache.set(uid, null);
            }
          }
          const recipient = userEmailCache.get(uid);
          if (recipient) {
            const outcome = await sendReminderEmail({
              to: recipient,
              subject: `${title} — ${task.reminderTime}`,
              heading: title,
              body: `Scheduled task due at ${task.reminderTime}: ${task.text}`,
              actionUrl: `${appUrl}${taskUrlPath}`,
              actionLabel: 'Open Quest Task',
            });
            if (outcome.sent) {
              emailSent += 1;
              await logRef.set({
                channel: 'email',
                taskId: docSnap.id,
                date: task.date,
                sentAt: new Date().toISOString(),
              });
            }
          }
        }
      }
    }

    return res.json({ checked, pushSent, emailSent });
  } catch {
    return res.status(500).json({ error: 'Reminder dispatch failed.' });
  }
}

const app = express();
app.disable('x-powered-by');
configureProxy(app);
app.use(helmet({ contentSecurityPolicy: false, referrerPolicy: { policy: referrerPolicy } }));
app.use(rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false }));
app.get('*', handleDispatch);
app.post('*', handleDispatch);

export default app;
