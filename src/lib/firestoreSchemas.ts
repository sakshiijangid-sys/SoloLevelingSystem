import { FieldValue } from 'firebase/firestore';
import { z } from 'zod';

function isFirestoreFieldValue(value: unknown): value is FieldValue {
  if (value instanceof FieldValue) return true;
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { _methodName?: unknown; isEqual?: unknown };
  return typeof candidate._methodName === 'string' && typeof candidate.isEqual === 'function';
}

export const documentId = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const uid = z.string().min(1).max(128);
const date = z.iso.date('Please choose a valid date (YYYY-MM-DD).');
const timestamp = z.custom<FieldValue>(isFirestoreFieldValue, 'Invalid server timestamp.');
const progress = z.number().min(0).max(100);
const xp = z.number().min(0);
const level = z.number().int().min(1);
const status = z.enum(['active', 'completed']);

export const projectProgress = z.object({
  progress, xp, level, status,
  completedAt: timestamp.nullable(),
});
export const projectWrite = projectProgress.omit({ completedAt: true }).extend({
  userId: uid,
  name: z.string().trim().min(1, 'Quest name is required.').max(100, 'Quest name must be 100 characters or fewer.'),
  description: z.string().max(2000, 'Description must be 2000 characters or fewer.'),
  goal: z.string().max(500, 'Main quest must be 500 characters or fewer.'),
  startDate: date,
  targetDate: date,
  createdAt: timestamp,
  lastProcessed: timestamp.optional(),
}).refine(project => project.targetDate >= project.startDate, {
  message: 'Target date must be on or after the start date.',
  path: ['targetDate'],
});

export const dailyCheckWrite = z.object({
  projectId: documentId,
  userId: uid,
  date,
  completed: z.boolean(),
});
export const dailyTaskChanges = z.object({
  text: z.string().trim().min(1).max(500),
  reminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  projectName: z.string().max(100),
  completed: z.boolean(),
}).partial();
export const dailyTaskWrite = dailyCheckWrite.extend({
  text: dailyTaskChanges.shape.text.unwrap(),
  reminderTime: dailyTaskChanges.shape.reminderTime,
  projectName: dailyTaskChanges.shape.projectName,
  createdAt: timestamp,
});

export const reportChanges = z.object({
  levels: z.array(z.object({
    id: z.string().min(1).max(200),
    projectId: documentId,
    name: z.string().min(1).max(100),
    isCompleted: z.boolean(),
    index: level,
  })).max(100),
});
export const reportWrite = reportChanges.extend({
  projectId: documentId,
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  summary: z.string().max(2000),
});

export const userProfileWrite = z.object({
  uid,
  lastDailyLoginDate: date,
  dailyLoginStreak: z.number().int().min(1),
  totalDailyBonusXP: z.number().int().min(0),
  lastClaimedAt: z.iso.datetime(),
});
export const chatMessageWrite = z.object({
  userId: uid,
  role: z.enum(['user', 'model']),
  text: z.string().min(1).max(32000),
  createdAt: timestamp,
});

export const notificationSettingsWrite = z.object({
  userId: uid,
  emailEnabled: z.boolean(),
  webPushEnabled: z.boolean(),
  timezone: z.string().min(1).max(80),
  leadMinutes: z.number().int().min(0).max(120),
  updatedAt: timestamp,
});

export const pushSubscriptionWrite = z.object({
  userId: uid,
  endpoint: z.string().url().max(1500).refine(url => url.startsWith('https://')),
  keys: z.object({
    p256dh: z.string().min(10).max(256),
    auth: z.string().min(10).max(256),
  }).strict(),
  userAgent: z.string().max(256),
  createdAt: timestamp,
});

