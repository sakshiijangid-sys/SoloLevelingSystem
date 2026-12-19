import express, { type Request, type Response } from 'express';
import crypto from 'crypto';
import helmet from 'helmet';
import { configureProxy, createRateLimiter, referrerPolicy } from '../../backend/security';
import {
  firebaseAdminServices,
  getUtcTimestampForLocalDateTime,
  getVapidConfig,
  isEmailConfigured,
  sendReminderEmail,
  sendWebPush,
  type PushSubscriptionRecord,
} from '../../backend/notifications';

const DISPATCH_WINDOW_MS = 15 * 60_000;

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

export async function dispatchDueReminders(now = new Date()) {
  const vapidConfigured = getVapidConfig().configured;
  const emailReady = isEmailConfigured();
  const { auth, db } = firebaseAdminServices();
  const appUrl = (process.env.APP_URL || 'https://solo-leveling-system-xi.vercel.app').replace(/\/$/, '');
  const nowMs = now.getTime();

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
  const projectNameCache = new Map<string, string>();
  const userEmailCache = new Map<string, string | null>();
  const subsCache = new Map<string, Array<{ ref: FirebaseFirestore.DocumentReference; data: PushSubscriptionRecord }>>();

  let checked = 0;
  let due = 0;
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
    if (!/^\d{2}:\d{2}$/.test(task.reminderTime) || !/^\d{4}-\d{2}-\d{2}$/.test(task.date)) continue;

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
        leadMinutes: typeof pref?.leadMinutes === 'number' ? Math.max(0, Math.min(120, Math.round(pref.leadMinutes))) : 0,
      });
    }

    const prefs = settingsCache.get(uid)!;
    if (!prefs.emailEnabled && !prefs.webPushEnabled) continue;

    const scheduledMs = getUtcTimestampForLocalDateTime(task.date, task.reminderTime, prefs.timezone);
    if (scheduledMs === null) continue;
    const notifyAtMs = scheduledMs - prefs.leadMinutes * 60_000;
    if (nowMs < notifyAtMs || nowMs >= notifyAtMs + DISPATCH_WINDOW_MS) continue;

    due += 1;

    // Resolve exact quest name from task or parent project document
    let questName = typeof task.projectName === 'string' ? task.projectName.trim() : '';
    if (!questName && task.projectId) {
      if (!projectNameCache.has(task.projectId)) {
        try {
          const projectSnap = await db.collection('projects').doc(task.projectId).get();
          const pData = projectSnap.exists ? (projectSnap.data() as { name?: string; userId?: string }) : undefined;
          // Only attach project name if the project belongs to the same task owner
          projectNameCache.set(
            task.projectId,
            pData && pData.userId === uid && typeof pData.name === 'string' ? pData.name.trim() : ''
          );
        } catch {
          projectNameCache.set(task.projectId, '');
        }
      }
      questName = projectNameCache.get(task.projectId) || '';
    }

    const taskName = task.text.trim();
    const displayQuest = questName || 'Active Quest';
    const timeKey = task.reminderTime.replace(':', '');
    const scheduleTag = `${task.date}_${timeKey}_l${prefs.leadMinutes}`;
    const taskUrlPath = task.projectId ? `/project/${encodeURIComponent(task.projectId)}` : '/today';
    const title = `Reminder: ${displayQuest}`;
    const body = `${taskName} (${task.reminderTime})`;

    // 1. Web Push Delivery
    if (prefs.webPushEnabled && vapidConfigured) {
      const logId = `${docSnap.id}_${scheduleTag}_push`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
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
            tag: `reminder-${docSnap.id}-${timeKey}`,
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
            reminderTime: task.reminderTime,
            sentAt: now.toISOString(),
          });
        }
      }
    }

    // 2. Email Delivery
    if (prefs.emailEnabled && emailReady) {
      const logId = `${docSnap.id}_${scheduleTag}_email`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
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
            subject: `Quest Reminder: ${taskName} — ${displayQuest} (${task.reminderTime})`,
            heading: taskName,
            body: `Your scheduled task for quest "${displayQuest}" is due at ${task.reminderTime}.`,
            questName: displayQuest,
            taskName,
            scheduledDate: task.date,
            scheduledTime: task.reminderTime,
            leadMinutes: prefs.leadMinutes,
            actionUrl: `${appUrl}${taskUrlPath}`,
            actionLabel: 'Open Quest Task',
          });
          if (outcome.sent) {
            emailSent += 1;
            await logRef.set({
              channel: 'email',
              taskId: docSnap.id,
              date: task.date,
              reminderTime: task.reminderTime,
              sentAt: now.toISOString(),
            });
          }
        }
      }
    }
  }

  return { checked, due, pushSent, emailSent };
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
    const result = await dispatchDueReminders(new Date());
    return res.json(result);
  } catch {
    return res.status(500).json({ error: 'Reminder dispatch failed.' });
  }
}

const app = express();
app.disable('x-powered-by');
configureProxy(app);
app.use(helmet({ contentSecurityPolicy: false, referrerPolicy: { policy: referrerPolicy } }));
app.use(createRateLimiter(10));
app.get('*', handleDispatch);
app.post('*', handleDispatch);

export default app;
