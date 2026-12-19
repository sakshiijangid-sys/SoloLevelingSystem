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
  questName?: string;
  taskName?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  leadMinutes?: number;
}

const FREE_WEBMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'me.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
]);

export function hasAdminCredentials(): boolean {
  const rawCredential = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!rawCredential) return false;
  try {
    const parsed = JSON.parse(rawCredential);
    return Boolean(parsed && typeof parsed === 'object' && parsed.project_id && parsed.private_key && parsed.client_email);
  } catch {
    return false;
  }
}

export function getReminderEmailWarning(): string | null {
  const fromEmail = (process.env.REMINDER_FROM_EMAIL || '').trim();
  if (!fromEmail) return null;
  const emailMatch = fromEmail.match(/<([^>]+)>/) || fromEmail.match(/([^\s<>]+@[^\s<>]+)/);
  const address = (emailMatch?.[1] || '').trim().toLowerCase();
  const domain = address.split('@')[1] || '';
  if (FREE_WEBMAIL_DOMAINS.has(domain)) {
    return `Resend cannot send from @${domain} addresses. Verify a custom domain in Resend (or use onboarding@resend.dev to test sending to your own Resend account email).`;
  }
  return null;
}

function getAdminApp() {
  if (getApps().length > 0) return getApp();
  const rawCredential = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID || readLocalFirebaseConfig().projectId;
  if (rawCredential) {
    return initializeApp({
      projectId,
      credential: cert(JSON.parse(rawCredential)),
    });
  }
  return initializeApp({
    projectId,
    credential: applicationDefault(),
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

  const senderWarning = getReminderEmailWarning();
  const safeHeading = escapeHtml(payload.heading);
  const safeBody = escapeHtml(payload.body);
  const safeUrl = /^https?:\/\//.test(payload.actionUrl) ? escapeHtml(payload.actionUrl) : 'https://solo-leveling-system-xi.vercel.app/today';
  const safeLabel = escapeHtml(payload.actionLabel);

  const detailRows: string[] = [];
  if (payload.questName) {
    detailRows.push(`
      <tr>
        <td style="padding:8px 0;color:#a1a1aa;font-size:12px;text-transform:uppercase;letter-spacing:0.08em;width:110px;vertical-align:top;">Quest</td>
        <td style="padding:8px 0;color:#f4f4f5;font-size:14px;font-weight:600;">${escapeHtml(payload.questName)}</td>
      </tr>`);
  }
  if (payload.taskName) {
    detailRows.push(`
      <tr>
        <td style="padding:8px 0;color:#a1a1aa;font-size:12px;text-transform:uppercase;letter-spacing:0.08em;width:110px;vertical-align:top;">Task</td>
        <td style="padding:8px 0;color:#ffffff;font-size:14px;font-weight:600;">${escapeHtml(payload.taskName)}</td>
      </tr>`);
  }
  if (payload.scheduledTime) {
    const timeLabel = payload.scheduledDate
      ? `${payload.scheduledDate} at ${payload.scheduledTime}`
      : payload.scheduledTime;
    const leadNote = payload.leadMinutes && payload.leadMinutes > 0
      ? ` (${payload.leadMinutes} min early reminder)`
      : '';
    detailRows.push(`
      <tr>
        <td style="padding:8px 0;color:#a1a1aa;font-size:12px;text-transform:uppercase;letter-spacing:0.08em;width:110px;vertical-align:top;">Scheduled</td>
        <td style="padding:8px 0;color:#c084fc;font-size:14px;font-weight:600;">${escapeHtml(timeLabel + leadNote)}</td>
      </tr>`);
  }

  const detailsBlock = detailRows.length > 0
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;padding:12px 16px;background:#09090b;border:1px solid #27272a;border-radius:12px;">
        ${detailRows.join('')}
      </table>`
    : '';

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
          <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#d4d4d8;">${safeBody}</p>
          ${detailsBlock}
          <a href="${safeUrl}" style="display:inline-block;padding:12px 20px;border-radius:10px;background:#9333ea;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;">${safeLabel}</a>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 28px;background:#09090b;color:#71717a;font-size:12px;line-height:1.5;">
          You are receiving this automated email because reminders are enabled in your Account Security settings.
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const textDetails = [
    payload.questName ? `Quest: ${payload.questName}` : '',
    payload.taskName ? `Task: ${payload.taskName}` : '',
    payload.scheduledTime
      ? `Scheduled: ${payload.scheduledDate ? `${payload.scheduledDate} at ` : ''}${payload.scheduledTime}`
      : '',
  ].filter(Boolean).join('\n');

  const text = `${payload.heading}\n\n${payload.body}${textDetails ? `\n\n${textDetails}` : ''}\n\n${payload.actionLabel}: ${payload.actionUrl}`;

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
      let providerMessage = '';
      try {
        const errBody = (await response.json()) as { message?: string; name?: string };
        if (typeof errBody?.message === 'string') {
          providerMessage = errBody.message.replace(/re_[A-Za-z0-9_]+/g, '[redacted]').slice(0, 180);
        }
      } catch {
        // Ignore unparseable error body
      }
      if (senderWarning && (response.status === 403 || response.status === 422)) {
        return { sent: false, error: senderWarning };
      }
      return {
        sent: false,
        error: providerMessage
          ? `Email delivery rejected: ${providerMessage}`
          : 'Email delivery request was rejected by the email provider.',
      };
    }
    return { sent: true };
  } catch {
    return { sent: false, error: 'Email provider could not be reached.' };
  }
}

function getSafeTimeZone(timeZone: string): string {
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return timeZone;
  } catch {
    return 'UTC';
  }
}

export function getLocalDateAndMinutes(timeZone: string, now: Date): { date: string; minutes: number } {
  const safeTz = getSafeTimeZone(timeZone);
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

/**
 * Convert a local wall-clock date/time (`YYYY-MM-DD`, `HH:mm`) in an IANA timezone
 * into the corresponding UTC epoch timestamp in milliseconds.
 */
export function getUtcTimestampForLocalDateTime(
  dateStr: string,
  timeStr: string,
  timeZone: string
): number | null {
  const dateMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const timeMatch = timeStr.match(/^(\d{2}):(\d{2})$/);
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;

  const safeTz = getSafeTimeZone(timeZone);
  const targetAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  const computeOffsetMs = (utcMs: number): number => {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(new Date(utcMs));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || '0');
    const localHour = get('hour') % 24;
    const zonedAsUtcMs = Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      localHour,
      get('minute'),
      get('second'),
      0
    );
    return zonedAsUtcMs - utcMs;
  };

  // Two-pass adjustment handles DST transitions cleanly
  const firstGuess = targetAsUtcMs - computeOffsetMs(targetAsUtcMs);
  return targetAsUtcMs - computeOffsetMs(firstGuess);
}
