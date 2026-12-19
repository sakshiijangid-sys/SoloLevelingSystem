import * as webpush from 'web-push';
import { applicationDefault, cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { readLocalFirebaseConfig } from './security';

export interface PushSubscriptionRecord {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface EmailPayload {
  to: string;
  subject: string;
  heading: string;
  body: string;
  actionUrl: string;
  actionLabel: string;
}

function getAdminApp() {
  if (getApps().length > 0) return getApp();
  const rawCredential = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID || readLocalFirebaseConfig().projectId;
  return initializeApp({
    projectId,
    credential: rawCredential ? cert(JSON.parse(rawCredential)) : applicationDefault(),
  });
}

export function firebaseAdminServices() {
  const app = getAdminApp();
  const databaseId = process.env.VITE_FIREBASE_DATABASE_ID || readLocalFirebaseConfig().firestoreDatabaseId;
  const db = databaseId && databaseId !== '(default)' ? getFirestore(app, databaseId) : getFirestore(app);
  return { auth: getAuth(app), db };
}

export function getVapidConfig() {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || '').trim() || 'mailto:reminders@example.com';

  if (!publicKey || !privateKey) {
    return { configured: false as const, publicKey: '' };
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  return { configured: true as const, publicKey };
}

export function isEmailConfigured() {
  return Boolean((process.env.RESEND_API_KEY || '').trim() && (process.env.REMINDER_FROM_EMAIL || '').trim());
}

export async function sendWebPush(
  subscription: PushSubscriptionRecord,
  payload: PushPayload
): Promise<{ sent: boolean; expired?: boolean; error?: string }> {
  const vapid = getVapidConfig();
  if (!vapid.configured) {
    return { sent: false, error: 'Web Push keys are not configured on the server.' };
  }

  try {
    await webpush.sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth,
        },
      },
      JSON.stringify(payload),
      { TTL: 3600 }
    );
    return { sent: true };
  } catch (err: unknown) {
    const statusCode =
      typeof err === 'object' && err !== null && 'statusCode' in err
        ? Number((err as { statusCode?: unknown }).statusCode)
        : 0;
    if (statusCode === 404 || statusCode === 410) {
      return { sent: false, expired: true, error: 'Subscription expired.' };
    }
    return { sent: false, error: 'Web Push delivery failed.' };
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendReminderEmail(
  payload: EmailPayload
): Promise<{ sent: boolean; error?: string }> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (process.env.REMINDER_FROM_EMAIL || '').trim();

  if (!apiKey || !fromEmail) {
    return { sent: false, error: 'Email provider is not configured on the server.' };
  }

  const safeHeading = escapeHtml(payload.heading);
  const safeBody = escapeHtml(payload.body);
  const safeUrl = /^https?:\/\//.test(payload.actionUrl) ? escapeHtml(payload.actionUrl) : 'https://solo-leveling-system-xi.vercel.app/today';
  const safeLabel = escapeHtml(payload.actionLabel);

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#09090b;color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#18181b;border:1px solid #27272a;border-radius:16px;overflow:hidden;">
      <tr>
        <td style="padding:24px 28px 16px;border-bottom:1px solid #27272a;">
          <p style="margin:0;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#a855f7;font-weight:700;">Solo Leveling System</p>
          <h1 style="margin:10px 0 0;font-size:20px;line-height:1.35;color:#ffffff;">${safeHeading}</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:22px 28px;">
          <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#d4d4d8;">${safeBody}</p>
          <a href="${safeUrl}" style="display:inline-block;padding:12px 20px;border-radius:10px;background:#9333ea;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;">${safeLabel}</a>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 28px;background:#09090b;color:#71717a;font-size:12px;line-height:1.5;">
          You are receiving this email because reminders are enabled in your Account Security settings.
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = `${payload.heading}\n\n${payload.body}\n\n${payload.actionLabel}: ${payload.actionUrl}`;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [payload.to],
        subject: payload.subject.slice(0, 160),
        html,
        text,
      }),
    });

    if (!response.ok) {
      return { sent: false, error: 'Email delivery request was rejected.' };
    }
    return { sent: true };
  } catch {
    return { sent: false, error: 'Email provider could not be reached.' };
  }
}

export function getLocalDateAndMinutes(timeZone: string, now: Date): { date: string; minutes: number } {
  let safeTz = 'UTC';
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    safeTz = timeZone;
  } catch {
    safeTz = 'UTC';
  }

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const hour = Number(get('hour')) % 24;
  const minute = Number(get('minute'));
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: hour * 60 + minute,
  };
}
