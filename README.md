# Solo Leveling System

<p align="center">
  <img src="./public/favicon.png" alt="Solo Leveling System Logo" width="72" />
</p>

<p align="center">
  A full-stack, gamified productivity and quest-tracking web app that turns personal goals into structured quests with XP, streaks, daily reminders, monthly reports, and an AI Oracle assistant.
</p>

<p align="center">
  <a href="https://solo-leveling-system-xi.vercel.app/">Live Demo</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#architecture--data-model">Architecture</a> ·
  <a href="#security-practices">Security</a> ·
  <a href="#run-locally">Run Locally</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white" alt="TypeScript 5.8" />
  <img src="https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white" alt="Vite 6" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/Firebase-12-FFCA28?logo=firebase&logoColor=black" alt="Firebase 12" />
  <img src="https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white" alt="Express 4" />
  <img src="https://img.shields.io/badge/Google%20Gemini-AI-4285F4?logo=google&logoColor=white" alt="Google Gemini AI" />
  <img src="https://img.shields.io/badge/Zod-4-3E67B1?logo=zod&logoColor=white" alt="Zod 4" />
</p>

---

## Screenshots

| Quest Dashboard | Today's Tasks & Calendar |
| :---: | :---: |
| ![Active Quests Dashboard](./docs/screenshots/dashboard.jpg) | ![Today's Tasks and Quest Calendar](./docs/screenshots/today-tasks.jpg) |

| AI Oracle Assistant | Account Security & 2FA |
| :---: | :---: |
| ![Solo Leveling Oracle AI Assistant](./docs/screenshots/oracle-chat.jpg) | ![Account Security Settings](./docs/screenshots/account-security.jpg) |

> *Screenshots show placeholder UI data only—no personal accounts, emails, or credentials are displayed.*

---

## Key Features

- **Quest & Project Tracking:** Create long-term goals with start/target dates, progress percentages, XP, levels, completion states, and monthly reports.
- **Daily Tasks & In-App Alarms:** Manage daily steps across quests, mark completions, set `HH:mm` reminder times, filter pending/completed items, and track daily streaks with bonus XP rewards.
- **AI Oracle Assistant (Gemini):** Server-side AI chat powered by `@google/genai` with model fallback (`gemini-helium`, `gemini-3.5-flash-lite`, `gemini-3.8-flash`), conversation history sanitization, and structured **function calling** (`createQuestWithTasks`) that atomically creates a quest and its daily tasks using a Firestore `writeBatch`.
- **Email-Only Authentication & 2FA:** Secure email/password sign-in with email verification (with automatic token refresh and clear error diagnostics), password resets, optional **TOTP authenticator-app MFA**, and one-click sign-out across all devices.
- **Visual Analytics:** Interactive Recharts progression charts inside the Profile modal tracking active, completed, and remaining quests over time.
- **Responsive Themes & Performance:** Dark and light modes, Framer Motion transitions, route-level lazy loading (`React.lazy` + `Suspense`), per-feature `ErrorBoundary` isolation, PWA manifest support, and dynamic per-route SEO metadata (`SeoHead`).

---

## Architecture & Data Model

This project pairs a **React + Vite SPA** with an **Express backend** (`server.ts`) and **Firebase**:

- **Client (`src/`):** Connects directly to Firestore using strict owner-based security rules and long-polling + multi-tab offline persistence.
- **Backend (`api/` & `backend/`):** Keeps `GEMINI_API_KEY` and Firebase Admin operations strictly server-side behind Bearer token verification, origin checks, Zod payload validation, and rate limiting. In development, Express mounts Vite middleware; in production, it serves `dist/` or deploys `/api/*` as Vercel serverless functions.

### Firestore Collections

| Path | Purpose | Access Rule |
| :--- | :--- | :--- |
| `projects/{projectId}` | Quest metadata (`name`, `goal`, `startDate`, `targetDate`, `xp`, `level`, `progress`, `status`) | Owner only (`userId == auth.uid`) |
| `projects/{projectId}/dailyTasks/{taskId}` | Subcollection of daily tasks with optional `reminderTime` | Owner only (`userId == auth.uid`) |
| `dailyChecks/{checkId}` | Daily completion check-ins linked to a quest | Owner only (`userId == auth.uid`) |
| `monthlyReports/{projectId}_{month}` | Monthly summaries with deterministic IDs | Project owner only; `list` disabled |
| `users/{userId}` | Daily login streak and bonus XP record | Self only (`isOwner(userId)`) |
| `users/{userId}/chatHistory/{messageId}` | Saved AI Oracle conversation history | Self only (`isOwner(userId)`) |

---

## Security Practices

No API keys, service account JSON files, or secrets are stored in this repository.

- **Owner-Isolated Firestore Rules (`firestore.rules`):** Deny-by-default rules enforcing strict per-user read/write isolation, immutable ownership fields (`userId`, `createdAt`), key allowlists via `diff().affectedKeys().hasOnly(...)`, and explicit ID/size/regex validation.
- **Dual-Layer Validation (`Zod v4`):** Shared schemas validate payloads on the client for instant feedback and again on the server before invoking Gemini or returning tool calls.
- **Server-Side AI Proxy:** `GEMINI_API_KEY` is never exposed to the browser (never use `VITE_GEMINI_API_KEY`). `/api/chat` requires a valid, email-verified Firebase ID token.
- **Hardened HTTP Middleware:** `helmet` security headers, production CSP & HSTS, same-origin + `x-forwarded-host` validation, `256kb` JSON payload caps, and `express-rate-limit` with single-hop `trust proxy` and spoof-resistant RFC 7239 `Forwarded` / IPv6-normalized `ipKeyGenerator` keys.
- **Safe Logging:** Error handlers avoid logging user emails, UIDs, or raw secrets.

### GitHub Secret Protection

The `.gitignore` explicitly blocks:

- All `.env` / `.env.*` files (only the placeholder `.env.example` template is tracked)
- `firebase-applet-config.json` (loaded optionally via `import.meta.glob` so clones build cleanly with environment variables)
- Any service account, credentials, or key files (`*firebase-adminsdk*.json`, `*service-account*.json`, `*credentials*.json`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`)
- Local build and hosting metadata (`dist/`, `.firebase/`, `.vercel/`)

Before pushing to GitHub, verify no sensitive files are staged:

```bash
git status
git ls-files | grep -E '\.env|firebase-applet-config|adminsdk|service[-_]account|\.pem$|\.key$'
```

> If you ever accidentally commit a key or service account JSON, revoke and rotate it immediately in Google Cloud / Firebase Console—deleting the file in a new commit does not remove it from Git history.

---

## Run Locally

### 1. Clone and install dependencies

```bash
git clone https://github.com/rriyansh/SoloLevelingSystem.git
cd SoloLevelingSystem
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and fill in your own project values:

```bash
cp .env.example .env
```

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Server only | Google Gemini API key for `/api/chat` (never prefix with `VITE_`) |
| `APP_URL` | Server | Hosted origin URL (e.g. `http://localhost:3000`) |
| `VITE_FIREBASE_API_KEY` | Client | Firebase Web App API key (restrict by HTTP referrer in Google Cloud) |
| `VITE_FIREBASE_AUTH_DOMAIN` | Client | Firebase Auth domain |
| `VITE_FIREBASE_PROJECT_ID` | Client / Server | Firebase Project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | Client | Firebase Storage bucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Client | Firebase Messaging sender ID |
| `VITE_FIREBASE_APP_ID` | Client | Firebase Web App ID |
| `VITE_FIREBASE_DATABASE_ID` | Client / Server | Named Firestore database ID (omit for `(default)`) |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Server only (optional) | Required for Auth session revocation checks (`verifyIdToken(..., true)` and `/api/auth/revoke-sessions`) |
| `TRUST_PROXY_HOPS` | Server (optional) | Set `1` behind a single proxy (auto-detected on Vercel/Cloud Run), `0` for direct traffic |
| `VITE_SENTRY_DSN` | Client (optional) | Optional Sentry error-reporting DSN |

### 3. Start the development server

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## Available Scripts

```bash
npm run dev       # Start the Express + Vite development server
npm run build     # Create a production build in dist/
npm run start     # Run the production Express server
npm run lint      # Run TypeScript type checking (tsc --noEmit)
npm run analyze   # Build with Vite bundle analyzer enabled
```

---

## Deploying to Vercel

1. Import the repository into Vercel.
2. Add all required environment variables under **Project Settings → Environment Variables** (keep `GEMINI_API_KEY` and `FIREBASE_SERVICE_ACCOUNT_JSON` server-side only).
3. Add your deployed domain to **Firebase Console → Authentication → Settings → Authorized domains**.
4. Restrict your Firebase Web API key by HTTP referrer in **Google Cloud Console → APIs & Services → Credentials**.
5. Deploy `firestore.rules` to your Firebase project (`firebase deploy --only firestore:rules`).

---

## Project Structure

```text
api/               Vercel/Express API routes (chat, session revocation)
backend/           Security headers, rate limiting, and Firebase Admin helpers
docs/screenshots/  README preview images (no secrets or personal data)
public/            Favicon, manifest, robots.txt, and sitemap.xml
src/components/    Navbar, AIChatbot, ProfileModal, AlarmMonitor, SeoHead, etc.
src/contexts/      AuthContext, ThemeContext, DailyBonusContext
src/lib/           Zod schemas (firestoreSchemas, chatSchemas) and helpers
src/pages/         Home, Login, NewProject, ProjectDetail, TodayTasks, Report, AccountSecurity
src/services/      Client Gemini API wrapper with auto token refresh
firestore.rules    Owner-isolated Firestore security rules
server.ts          Express entry point with Vite dev middleware and streaming API
```

---

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
