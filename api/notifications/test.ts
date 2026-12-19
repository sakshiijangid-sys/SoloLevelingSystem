import express from 'express';
import { z } from 'zod';
import { configureProxy, apiSecurity } from '../../backend/security';
import {
  firebaseAdminServices,
  getVapidConfig,
  isEmailConfigured,
  sendReminderEmail,
  sendWebPush,
  type PushSubscriptionRecord,
} from '../../backend/notifications';

const testSchema = z.object({
  channel: z.enum(['webpush', 'email', 'both']),
}).strict();

const app = express();
app.disable('x-powered-by');
configureProxy(app);
app.use(apiSecurity(5));

app.post('*', async (req, res) => {
  const parsed = testSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid test notification request.' });
  }

  const { uid, email } = res.locals.user as { uid: string; email?: string };
  const { channel } = parsed.data;
  const appUrl = (process.env.APP_URL || 'https://solo-leveling-system-xi.vercel.app').replace(/\/$/, '');

  const results: {
    webPush?: { attempted: number; delivered: number; error?: string };
    email?: { delivered: boolean; error?: string };
  } = {};

  if (channel === 'webpush' || channel === 'both') {
    const vapid = getVapidConfig();
    if (!vapid.configured) {
      results.webPush = {
        attempted: 0,
        delivered: 0,
        error: 'Web Push keys (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY) are not configured on the server yet.',
      };
    } else {
      try {
        const { db } = firebaseAdminServices();
        const snap = await db.collection('users').doc(uid).collection('pushSubscriptions').limit(10).get();
        if (snap.empty) {
          results.webPush = {
            attempted: 0,
            delivered: 0,
            error: 'No subscribed browser devices found for this account yet.',
          };
        } else {
          let delivered = 0;
          const payload = {
            title: 'Solo Leveling System — Test Reminder',
            body: 'Background Web Push notifications are active on this device.',
            url: '/today',
            tag: 'test-reminder',
          };
          for (const docSnap of snap.docs) {
            const sub = docSnap.data() as PushSubscriptionRecord;
            if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) continue;
            const outcome = await sendWebPush(sub, payload);
            if (outcome.sent) delivered += 1;
            else if (outcome.expired) {
              await docSnap.ref.delete().catch(() => {});
            }
          }
          results.webPush = {
            attempted: snap.size,
            delivered,
            error: delivered === 0 ? 'Push delivery failed or subscriptions expired.' : undefined,
          };
        }
      } catch {
        results.webPush = {
          attempted: 0,
          delivered: 0,
          error: 'Could not read saved push subscriptions on the server.',
        };
      }
    }
  }

  if (channel === 'email' || channel === 'both') {
    if (!email) {
      results.email = { delivered: false, error: 'No verified email address found on your account.' };
    } else if (!isEmailConfigured()) {
      results.email = {
        delivered: false,
        error: 'Email delivery (RESEND_API_KEY / REMINDER_FROM_EMAIL) is not configured on the server yet.',
      };
    } else {
      const outcome = await sendReminderEmail({
        to: email,
        subject: 'Quest Reminder Test — Solo Leveling System',
        heading: 'Email reminders are active',
        body: 'You will receive automated task reminders in this inbox at each scheduled time with your exact quest and task name, even when your browser is closed.',
        questName: 'Sample Quest',
        taskName: 'Complete daily training check-in',
        scheduledTime: '09:00',
        actionUrl: `${appUrl}/today`,
        actionLabel: "Open Today's Tasks",
      });
      results.email = {
        delivered: outcome.sent,
        error: outcome.error,
      };
    }
  }

  return res.json({ results });
});

export default app;
