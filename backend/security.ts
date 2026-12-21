import express, { type Request, type Response, type NextFunction } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import helmet from 'helmet';
import fs from 'fs';
import { isIP } from 'net';
import path from 'path';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export function readLocalFirebaseConfig(): { projectId?: string; firestoreDatabaseId?: string } {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, 'utf8'));
    }
  } catch {
    // Ignore missing or unreadable local config on external hosts like Vercel
  }
  return {};
}

export const referrerPolicy = 'strict-origin-when-cross-origin';
export const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' https://www.gstatic.com https://www.google.com https://www.recaptcha.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebaseapp.com https://*.web.app https://*.firebasestorage.app https://www.google.com https://www.recaptcha.net https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.ingest.de.sentry.io",
  "frame-src 'self' https://www.google.com https://www.recaptcha.net",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function firebaseAdmin() {
  const rawCredential = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID || readLocalFirebaseConfig().projectId;
  const app = getApps()[0] ?? initializeApp(
    rawCredential
      ? { projectId, credential: cert(JSON.parse(rawCredential)) }
      : { projectId }
  );
  return getAuth(app);
}

export function getTrustProxyHops(): number {
  const configured = process.env.TRUST_PROXY_HOPS?.trim();
  if (configured === '0') return 0;
  if (configured && /^[1-9]\d*$/.test(configured)) return Number(configured);
  const behindManagedProxy = Boolean(
    process.env.VERCEL ||
    process.env.K_SERVICE ||
    process.env.K_REVISION ||
    process.env.CLOUD_RUN_JOB ||
    process.env.RENDER ||
    process.env.FLY_APP_NAME
  );
  return behindManagedProxy ? 1 : 0;
}

export function configureProxy(app: ReturnType<typeof express>) {
  const hops = getTrustProxyHops();
  app.set('trust proxy', hops > 0 ? hops : false);
}

function extractForwardedClientIp(header: string | undefined, trustedHops: number): string | null {
  if (!header || trustedHops <= 0) return null;
  const ips: string[] = [];
  for (const part of header.split(',')) {
    const match = part.match(/(?:^|;)\s*for\s*=\s*(?:"([^"]+)"|([^;\s]+))/i);
    if (!match) continue;
    let candidate = (match[1] ?? match[2] ?? '').trim();
    if (!candidate) continue;
    if (candidate.startsWith('[')) {
      const endBracket = candidate.indexOf(']');
      if (endBracket === -1) continue;
      candidate = candidate.slice(1, endBracket);
    } else if (candidate.includes(':') && candidate.indexOf(':') === candidate.lastIndexOf(':')) {
      candidate = candidate.slice(0, candidate.lastIndexOf(':'));
    }
    if (isIP(candidate) !== 0) {
      ips.push(candidate);
    }
  }
  if (ips.length === 0) return null;
  return ips[Math.max(0, ips.length - trustedHops)];
}

export function createRateLimiter(limit: number, message = 'Too many requests. Try again in a minute.') {
  const trustedHops = getTrustProxyHops();
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req: Request) => {
      const socketAddr = req.socket?.remoteAddress;
      let rawIp = req.ip;
      if (trustedHops > 0 && (!rawIp || rawIp === socketAddr)) {
        const forwardedHeader = req.get('Forwarded');
        const forwardedIp = extractForwardedClientIp(forwardedHeader, trustedHops);
        if (forwardedIp) rawIp = forwardedIp;
      }
      const candidate = rawIp || socketAddr;
      if (candidate && isIP(candidate) !== 0) {
        return ipKeyGenerator(candidate);
      }
      return 'unknown';
    },
    message: { error: message },
  });
}

export function apiSecurity(limit: number) {
  const router = express.Router();
  router.use(helmet({ contentSecurityPolicy: false, crossOriginOpenerPolicy: { policy: 'same-origin' }, referrerPolicy: { policy: referrerPolicy } }));
  router.use((req, res, next) => {
    const origin = req.get('Origin');
    const configured = process.env.APP_URL;
    const allowed = configured && /^https?:\/\//.test(configured)
      ? new URL(configured).origin
      : undefined;
    const host = req.get('host');
    const forwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim();
    const matchesHost = (h?: string) => Boolean(h) && (
      origin === `https://${h}` ||
      (process.env.NODE_ENV !== 'production' && origin === `http://${h}`)
    );
    const sameOrigin = matchesHost(host) || matchesHost(forwardedHost);
    if (origin && origin !== allowed && !sameOrigin) {
      return res.status(403).json({ error: 'Origin not allowed.' });
    }
    if (allowed && origin === allowed) {
      res.set('Access-Control-Allow-Origin', allowed);
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.vary('Origin');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  router.use(createRateLimiter(limit));
  router.use(express.json({ limit: '256kb' }));
  router.use((error: { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const status = error.status === 413 ? 413 : 400;
    res.status(status).json({ error: status === 413 ? 'Request is too large.' : 'Invalid JSON.' });
  });
  router.use(async (req, res, next) => {
    if (req.body && Buffer.byteLength(JSON.stringify(req.body)) > 256 * 1024) {
      return res.status(413).json({ error: 'Request is too large.' });
    }
    const token = req.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return res.status(401).json({ error: 'Sign in to continue.' });
    try {
      const checkRevoked = Boolean((process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim());
      res.locals.user = await firebaseAdmin().verifyIdToken(token, checkRevoked);
    } catch {
      return res.status(401).json({ error: 'Your session could not be verified. Please sign out and sign back in.' });
    }
    if (!res.locals.user.email_verified) {
      return res.status(403).json({ error: 'Verify your email to continue.' });
    }
    next();
  });
  return router;
}
