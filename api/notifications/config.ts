import express from 'express';
import { configureProxy, apiSecurity } from '../../backend/security';
import {
  getReminderEmailWarning,
  getVapidConfig,
  hasAdminCredentials,
  isEmailConfigured,
} from '../../backend/notifications';

const app = express();
app.disable('x-powered-by');
configureProxy(app);
app.use(apiSecurity(30));

app.get('*', (_req, res) => {
  const vapid = getVapidConfig();
  return res.json({
    webPushConfigured: vapid.configured,
    vapidPublicKey: vapid.publicKey || null,
    emailConfigured: isEmailConfigured(),
    emailSenderWarning: getReminderEmailWarning(),
    adminConfigured: hasAdminCredentials(),
    cronConfigured: (process.env.CRON_SECRET || '').trim().length >= 16,
  });
});

export default app;
