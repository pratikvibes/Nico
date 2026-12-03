<p align="center">
  <img src="public/nico-logo-full.svg" alt="Nico" height="84" />
</p>

<p align="center">
  <b>A private, two-person chat app with a cat for a mascot.</b><br/>
  React · Vite · TypeScript · Supabase · Vercel
</p>

---

## Table of contents

1. [What is Nico?](#1-what-is-nico)
2. [Features](#2-features)
3. [How to use it](#3-how-to-use-it)
4. [Tech stack & project structure](#4-tech-stack--project-structure)
5. [Environment variables](#5-environment-variables)
6. [Run locally](#6-run-locally)
7. [Deploy guide](#7-deploy-guide)
8. [Supabase keep-alive ping](#8-supabase-keep-alive-ping-daily)
9. [Optional bots (Telegram / Instagram)](#9-optional-bots-telegram--instagram)
10. [Security notes](#10-security-notes)
11. [Troubleshooting](#11-troubleshooting)
12. [Branding & logo](#12-branding--logo)

---

## 1. What is Nico?

Nico is a private chat room built for **exactly two people**. It looks and feels like a modern messenger (replies, reactions, voice notes, video calls, GIFs, games) but sits behind an **access-code gateway**, encrypts message text in the browser, and lives entirely on free-tier infrastructure (Supabase + Vercel).

- Two fixed accounts: **Bruh** and **Bleh** (`bruh@chat.local`, `bleh@chat.local`).
- **Bleh** is the default admin and can moderate the other user.
- The chat keeps the **latest 400 messages**; older ones are deleted automatically by a database trigger.

---

## 2. Features

### Messaging
- Real-time text chat with typing indicators, online/last-seen presence and **seen** receipts.
- **Reply** to any message, **edit** your own messages (with an **edit history** popup) and **copy** message text. Right-click an image for copy/save options.
- Emoji **reactions** (quick bar + full picker). Double-tap a message to send a ❤️.
- Unread divider, unread counter in the tab title and a **red badge on the favicon** while the tab is in the background.
- Reply previews for text, images, video, GIFs, audio and files.
- Link previews and rich embeds for **YouTube**, **Instagram** and **Pinterest** links, plus a music card.

### Media
- Send **images, videos, audio, files, GIFs and stickers** (Giphy search, star your favourites).
- Record and send **voice messages**.
- **Spoiler** media, **view-once** images/videos, and **hidden inline text** using `||like this||`.
- Grouped media albums and a full-screen viewer.

### Calls
- 1-to-1 **video calls** over WebRTC with an incoming-call banner.
- Admin panel to configure a **TURN provider** (Cloudflare, Metered or ExpressTURN) so calls work behind strict NATs. Falls back to Google STUN if none is set.

### Fun
- **Games inside the chat:** Rock-Paper-Scissors, Tic-Tac-Toe and Chess, with a win/loss/draw **leaderboard**.
- **Emoji rain** when a message is a single supported emoji, and **meme triggers** for certain words.
- **RunCat** — a little cat in the chat header that sleeps when the other person is offline, walks when they are online and runs while they are typing.
- **AI assistant:** `@ai <question>` for a text answer, `@ai-image <description>` to generate an image.

### Admin & safety
- Admin tools: mute, kick, ban/unban, grant/remove admin, clear chat/media/games/AI messages, storage indicator.
- Banned users are ejected **instantly** (realtime) and see a ban screen.
- Optional **Discord backup** of messages and media through webhooks.
- Optional **Telegram notifications** (disguised as a weather report) when the admin is offline.

### Privacy & security
- **AES-256-GCM** encryption of message text in the browser (key served only to signed-in users by the `chat-key` edge function).
- **Time-based gateway** in front of the login screen.
- Row Level Security on every table; AI endpoints verify the Supabase session server-side.

---

## 3. How to use it

### 3.1 Getting in

1. Open the site. You see a dark page asking for an **access code**.
2. The code is the **current time in 24-hour `HHMM` format** on your device, e.g. 4:56 AM → `0456`, 4:30 PM → `1630`. It changes every minute.
3. Entering the decoy code `2026` shows a fake "ERR_CONNECTION_REFUSED" page instead.
4. After the gateway, pick your profile (**Bruh** or **Bleh**), enter the password you set in Supabase and press Enter.

### 3.2 Everyday chat

| Action | How |
|---|---|
| Send a message | Type and press **Enter** |
| Reply / react / edit / copy | Use the action buttons that appear on a message (long-press on mobile for the quick reaction bar) |
| Quick ❤️ react | Double-tap a message |
| Attach media or files | Use the attach button next to the input |
| GIFs & stickers | Open the emoji/GIF picker, search Giphy, tap the ⭐ to save favourites |
| Voice message | Hold/tap the microphone, then send the preview |
| Hide text inline | Wrap it: `||secret text||` |
| View-once / spoiler | Choose the option when sending an image or video |
| Video call | Tap the camera icon in the header |

### 3.3 Slash commands

Type `/` in the input to see suggestions.

| Command | What it does |
|---|---|
| `/rps` · `/ttt` · `/chess` | Start a game in the chat |
| `/leaderboard` | Show the game leaderboard |
| `/clear` · `/clear 50` | Clear all messages / the 50 oldest |
| `/recent 10` | Delete the 10 most recent messages |
| `/clear-images` · `/clear-videos` · `/clear-media` · `/clear-files` | Remove that media type (also from storage) |
| `/clear-ai` | Remove AI replies and the prompts they answered |
| `/media` | Clear games and leaderboard messages |
| `@ai <question>` | AI text reply |
| `@ai-image <description>` | AI image generation |

**Admin only:** `/kick` · `/ban` · `/unban` · `/mute` · `/unmute` (they act on the other user).

---

## 4. Tech stack & project structure

**Stack:** React 18 · Vite · TypeScript · Tailwind + shadcn/ui · Supabase (Auth, Postgres, Realtime, Storage, Edge Functions) · Vercel serverless functions · pnpm.

```
.
├── api/                      Vercel serverless functions
│   ├── ai-reply.ts           POST /api/ai-reply     (Groq → Gemini fallback)
│   ├── ai-image.ts           POST /api/ai-image     (Gemini image generation)
│   ├── pinterest-preview.ts  GET  /api/pinterest-preview
│   ├── keepalive.ts          GET  /api/keepalive    (daily Supabase ping)
│   └── _verifyUser.ts        Server-side Supabase token check
├── bots/                     Optional Node workers (Telegram forward, Instagram reel)
├── public/                   Static files — nico-logo.svg, nico-logo-full.svg, apple-touch-icon.png
├── src/
│   ├── components/           ChatBox, LoginPage, GatewayPage, chat/*, ui/*
│   ├── integrations/supabase Supabase client + generated types
│   ├── lib/                  crypto (AES-GCM), Discord backup, media helpers
│   └── pages/                Index (auth + ban routing), NotFound
├── supabase/
│   ├── schema.sql            Base schema dump
│   ├── migrations/           Incremental SQL (includes the keep-alive migration)
│   └── functions/            Edge functions (chat-key, discord-*, tg-*)
├── .github/workflows/        keepalive.yml (backup daily ping)
├── vercel.json               Build, SPA rewrites and the daily cron
└── .env.example              Every variable in one place
```

---

## 5. Environment variables

Copy `.env.example` to `.env` for local work. **Never commit real secrets.**

### 5.1 Frontend (public by design)

| Variable | Required | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | ✅ | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | ✅ | Supabase **anon / publishable** key |
| `VITE_SUPABASE_PROJECT_ID` | ✅ | The `<project-ref>` part of the URL |
| `VITE_GIPHY_API_KEY` | optional | GIF / sticker search ([developers.giphy.com](https://developers.giphy.com)) |

> Anything starting with `VITE_` ends up in the browser bundle. Only put public values here.

### 5.2 Vercel serverless functions (server only)

| Variable | Required | Purpose |
|---|---|---|
| `GROQ_API_KEY` | optional | `@ai` text replies (primary) |
| `GEMINI_API_KEY` | optional | `@ai` fallback and `@ai-image` |
| `CRON_SECRET` | recommended | Protects `/api/keepalive`; Vercel Cron sends it automatically |

The API routes also read the two `VITE_SUPABASE_*` values above to verify sessions.

### 5.3 Supabase Edge Function secrets

Set with `supabase secrets set NAME=value` or in **Dashboard → Edge Functions → Secrets**. `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are provided automatically.

| Secret | Used by | Purpose |
|---|---|---|
| `CHAT_SECRET` | `chat-key` | Long random string used to derive the message encryption key. **Do not change it later** or old messages become unreadable. |
| `DISCORD_WEBHOOK_URL` | `discord-relay`, `discord-backup` | General backup channel (optional) |
| `DISCORD_WEBHOOK_PHOTOS` / `_VIDEOS` / `_AUDIO` / `_FILES` | `discord-media-router` | Per-media-type backup channels (optional) |
| `TG_NOTIFY_SECRET` | `tg-notify` | Shared secret sent by the DB trigger (optional) |
| `TG_CHAT_ID` | `tg-notify` | Telegram chat that receives notifications (optional) |
| `ADMIN_DISPLAY_NAME` | `tg-notify` | Defaults to `Bleh` |
| `LOCATION` | `tg-notify` | City used for the weather disguise, e.g. `London,UK` |
| `LOVABLE_API_KEY`, `TELEGRAM_API_KEY` | `tg-notify` | Needed only if you use the Lovable Telegram connector gateway |

### 5.4 GitHub Actions secrets (backup keep-alive)

| Secret | Value |
|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | Your anon / publishable key |

### 5.5 Bots (`bots/`)

See [section 9](#9-optional-bots-telegram--instagram).

---

## 6. Run locally

**Requirements:** Node.js 20+ and **pnpm** (the project blocks npm/yarn on purpose).

```bash
# 1. install
npm i -g pnpm
pnpm install

# 2. configure
cp .env.example .env        # fill in the three VITE_SUPABASE_* values

# 3. start the dev server
pnpm dev                    # http://localhost:8080  (or set PORT=5000)
```

The dev server also serves `/api/ai-reply`, `/api/ai-image`, `/api/pinterest-preview` and `/api/keepalive`, so these work locally without Vercel (put the server-only keys in `.env` too).

Other scripts:

```bash
pnpm build        # production build → dist/public
pnpm serve        # preview the production build
pnpm typecheck    # TypeScript check
```

---

## 7. Deploy guide

Order matters: **Supabase first, then Vercel, then (optionally) bots.**

### Step 1 — Create the Supabase project

1. Create a project at [supabase.com](https://supabase.com).
2. Copy **Project URL**, **anon key** and **Project ref** from *Settings → API*.

### Step 2 — Create the two users

*Authentication → Users → Add user* (tick **Auto Confirm**):

| Email | Password |
|---|---|
| `bruh@chat.local` | your choice |
| `bleh@chat.local` | your choice |

Do not rename the emails. The display name shown in the app is the part before the `@`, capitalised, and the database policies rely on it.

### Step 3 — Create the database

*SQL Editor → New query.*

**Brand-new project:**

1. Paste `supabase/schema.sql` **after deleting** the lines that start with `\restrict` / `\unrestrict` and the `CREATE SCHEMA public;` and `COMMENT ON SCHEMA public` statements (they are pg_dump extras and fail in the SQL editor). Run it.
2. Run the migrations in filename order from `supabase/migrations/`, skipping any that fail with "already exists". Pay attention to:
   - `…20260707…sql` adds `is_view_once` / `viewed_at` to `messages` (needed for view-once media).
   - `…20260809034820…sql` hardens policies **and contains a hard-coded project URL and notify secret. Edit both to your own values before running it**, or skip it if you do not use Telegram notifications.
   - `…20260810000000_keepalive_pings.sql` adds the daily ping (section 8).
3. Make Bleh the admin:
   ```sql
   insert into public.admin_roles (user_name, granted_by) values ('Bleh', 'Bleh');
   ```

**Existing project** (already running): you only need to run `supabase/migrations/20260810000000_keepalive_pings.sql`.

### Step 4 — Storage buckets

*Storage → New bucket*, create two **public** buckets named exactly:

- `chat-images`
- `chat-files`

### Step 5 — Realtime

*Database → Replication* (or *Realtime*): enable realtime for these tables:
`messages`, `message_reactions`, `user_presence`, `game_sessions`, `game_scores`, `mute_status`, `banned_users`, `admin_roles`.

### Step 6 — Edge functions

```bash
npm i -g supabase
supabase login
supabase link --project-ref <project-ref>

supabase secrets set CHAT_SECRET="$(openssl rand -hex 32)"
# optional extras: DISCORD_WEBHOOK_URL, DISCORD_WEBHOOK_PHOTOS, ... (see 5.3)

supabase functions deploy chat-key discord-relay discord-backup discord-media-router tg-forward tg-notify
```

Only `chat-key` is essential. Without it messages are sent **unencrypted** (the app logs a warning).

### Step 7 — Deploy the site on Vercel

1. Push this repo to GitHub.
2. [vercel.com](https://vercel.com) → **Add New → Project** → import the repo.
3. Vercel reads `vercel.json`: build command `pnpm run build`, output `dist/public`, SPA rewrites, and the daily cron.
4. Add the environment variables from [5.1](#51-frontend-public-by-design) and [5.2](#52-vercel-serverless-functions-server-only).
5. Click **Deploy**.

Generate a `CRON_SECRET` with `openssl rand -hex 32`. After the first deploy, redeploy once so the cron picks it up.

### Step 8 — First login

Open your Vercel URL → enter the time code (`HHMM`) → choose a profile → log in.

### Alternative hosts

The repo also contains a `.replit` file, so it runs on Replit (`PORT=5000 pnpm dev`) with the same variables set as Secrets. Any static host works for the front end, but the `/api/*` routes need Vercel-compatible serverless functions.

---

## 8. Supabase keep-alive ping (daily)

Free-tier Supabase projects **pause after about 7 days of inactivity**. Nico ships a built-in daily "touch" that prevents this and keeps a tiny history of the last 10 days.

### How it works

- A scheduler calls the **ping point** once a day.
- The ping point runs the SQL function `public.keepalive_ping(p_source)`.
- The function stores **one row per UTC day** in `public.keepalive_pings` (a second call on the same day only increases `hits`).
- A trigger keeps **only the newest 10 rows**: when a new day is added, the oldest row is deleted automatically.
- The table is locked down (RLS on, no access for `anon`/`authenticated`). The function is the only way in.

### The ping point

| | |
|---|---|
| **Main ping point** | `GET https://<your-vercel-domain>/api/keepalive` |
| **Direct Supabase endpoint** | `POST https://<project-ref>.supabase.co/rest/v1/rpc/keepalive_ping` |
| **SQL function** | `public.keepalive_ping(p_source text)` |
| **Table** | `public.keepalive_pings` |

Direct call example:

```bash
curl -X POST "https://<project-ref>.supabase.co/rest/v1/rpc/keepalive_ping" \
  -H "apikey: <anon-key>" \
  -H "Authorization: Bearer <anon-key>" \
  -H "Content-Type: application/json" \
  -d '{"p_source":"manual"}'
```

Example response:

```json
{ "ok": true, "ping_date": "2026-12-03", "source": "manual", "hits_today": 1, "rows_kept": 1, "max_rows": 10 }
```

If `CRON_SECRET` is set, call the Vercel route with `-H "Authorization: Bearer <CRON_SECRET>"`.

### Schedulers (already configured)

| Scheduler | When | Setup |
|---|---|---|
| **Vercel Cron** (`vercel.json`) | every day 03:00 UTC | Set `CRON_SECRET` + the Supabase variables. Runs on production deployments only. |
| **GitHub Actions** (`.github/workflows/keepalive.yml`) | every day 03:30 UTC | Add repo secrets `SUPABASE_URL` and `SUPABASE_ANON_KEY`. You can also run it by hand from the *Actions* tab. |

Using both is safe: the second call of the day just becomes `hits = 2`. Note that GitHub pauses scheduled workflows after 60 days without repository activity, and Vercel Hobby runs cron jobs once a day at an approximate time inside the scheduled hour.

### Check that it works

```sql
select ping_date, source, hits, last_hit_at
from public.keepalive_pings
order by ping_date desc;
```

You should see at most 10 rows, one per day.

---

## 9. Optional bots (Telegram / Instagram)

Two independent Node workers live in `bots/`, deployed on [Render](https://render.com) as **Background Workers**:

| Bot | File | Purpose |
|---|---|---|
| Telegram Forward Bot | `telegram-forward-bot.js` | Notifies the admin on Telegram (weather-report disguise) when the other user writes and the admin is offline |
| Instagram Reel Bot | `instagram-reel-bot.js` | Send an Instagram link to the bot and it appears in the chat |

Create **two separate bots** with [@BotFather](https://t.me/BotFather). Variables:

| Variable | Bot | Purpose |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `ADMIN_SENDER_ID` | both | Service-role access and the admin's `auth.users` id |
| `TG_FWD_BOT_TOKEN`, `TG_CHAT_ID`, `CHAT_SECRET` | forward | Bot token, destination chat, same `CHAT_SECRET` as the edge function |
| `LOCATION`, `ADMIN_DISPLAY_NAME` | forward (optional) | Weather city / admin display name |
| `TG_IG_BOT_TOKEN`, `ADMIN_TG_USER_ID` | Instagram | Bot token and the only Telegram user allowed to use it |

Start commands: `npm run tg-bot` and `npm run ig-bot` (from `bots/`). Full walkthrough: [`bots/README.md`](bots/README.md).

> The service-role key bypasses Row Level Security. Keep it only in the worker's environment.

---

## 10. Security notes

- The **anon / publishable** key is meant to be public. The **service-role** key, `CHAT_SECRET`, `CRON_SECRET`, AI keys and Discord/Telegram tokens are not. Keep them in secrets only.
- `supabase/migrations/20260809034820_*.sql` contains a hard-coded Supabase project URL and a notify secret. Replace them with your own values and **rotate that secret** if the repository is public.
- The time-based gateway is an obfuscation layer, not authentication. Real access control is the Supabase login plus Row Level Security.
- Message text is encrypted in the browser, but the key is served by your own project, so treat this as protection of data at rest, not as end-to-end encryption against the project owner.
- Some internal identifiers still start with `nest-` on purpose (for example the encryption salt `nest-chat-salt-v1` and realtime channel names). **Do not rename the salt**: it would make every existing encrypted message unreadable.
- `.env` and `.env.local` in the repo contain only public Supabase values. Do not add private keys there.

---

## 11. Troubleshooting

| Problem | Fix |
|---|---|
| `Use pnpm instead` during install | Run `npm i -g pnpm`, then `pnpm install`. |
| pnpm says build scripts were ignored | Run `pnpm approve-builds` and allow `esbuild`. |
| "Invalid password" on login | Check the user exists in Supabase Auth with the exact `bruh@chat.local` / `bleh@chat.local` emails. |
| Access code rejected | Use the current device time as `HHMM` (24h). It changes every minute. |
| Messages appear unencrypted | Deploy `chat-key` and set `CHAT_SECRET`. |
| Image/file upload fails | Make sure the public buckets `chat-images` and `chat-files` exist. |
| Messages don't update live | Enable Realtime for the tables listed in Step 5. |
| `@ai` says unauthorized / not configured | Set `GROQ_API_KEY` / `GEMINI_API_KEY` on Vercel and redeploy. |
| `/api/keepalive` returns 401 | `CRON_SECRET` is set; send `Authorization: Bearer <CRON_SECRET>`. |
| `/api/keepalive` returns 502 | The migration was not applied yet (function `keepalive_ping` missing) or the Supabase variables are wrong. |
| GIF search is empty | Set `VITE_GIPHY_API_KEY`. |

---

## 12. Branding & logo

The Nico logo is the black cat-mask silhouette supplied for the project, traced to a clean vector so it stays sharp at any size. The word **Nico** is set in Syne (the app's display font) and converted to outlines so it renders identically everywhere.

| File | Use |
|---|---|
| `public/nico-logo.svg` | White cat mask on a violet→magenta tile — favicon, gateway page |
| `public/nico-logo-full.svg` | Cat mask + "Nico" lockup — login page, README |
| `public/apple-touch-icon.png` | 180×180 home-screen icon |

Brand colours: violet `#6D28D9` → magenta `#C026D3` (tile), `#7C3AED` → `#D946EF` (mark and wordmark), white mask on the tile.
