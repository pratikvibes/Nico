# Nico Bots

Two independent Node.js background workers that extend the Nico chat:

| Bot | File | What it does |
|-----|------|--------------|
| **Telegram Forward Bot** | `telegram-forward-bot.js` | Listens to Supabase Realtime. When the *other* user sends a message and bleh is offline, sends bleh a Telegram notification (disguised as a weather report) with the decrypted preview. Persists "already notified" state to `bot_session` so restarts don't double-notify. |
| **Instagram Reel Bot** | `instagram-reel-bot.js` | Private Telegram bot. Bleh sends an IG URL → bot inserts it as a chat message (`file_type: "instagram"`) so it appears in Nico as if bleh sent it. |

They are **two separate Telegram bots** — create two distinct bots with [@BotFather](https://t.me/BotFather) and keep their tokens straight.

---

## 1. Create the two Telegram bots

In Telegram, open [@BotFather](https://t.me/BotFather) and run `/newbot` **twice** — once per bot. Save each token; you'll paste it into the matching env var below.

| Token from BotFather | Goes into env var | Used by |
|----------------------|-------------------|---------|
| Bot #1 token | `TG_FWD_BOT_TOKEN` | `telegram-forward-bot.js` |
| Bot #2 token | `TG_IG_BOT_TOKEN`  | `instagram-reel-bot.js`   |

Get your own Telegram numeric IDs from [@userinfobot](https://t.me/userinfobot):
- `TG_CHAT_ID` — chat ID where forward notifications land (usually same as your user ID for a private chat).
- `ADMIN_TG_USER_ID` — your numeric user ID; the IG bot rejects everyone else.

---

## 2. Env var reference

### Shared (both bots)

| Var | Description |
|-----|-------------|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_SERVICE_KEY` | Supabase **service-role** secret key (Project → Settings → API). Required so the bots can bypass RLS. |
| `ADMIN_SENDER_ID` | UUID of bleh in `auth.users`. Run `select id from auth.users where email = '<bleh email>';`. |

### Telegram Forward Bot only

| Var | Required | Description |
|-----|----------|-------------|
| `TG_FWD_BOT_TOKEN` | ✅ | Bot #1 token. |
| `TG_CHAT_ID`       | ✅ | Bleh's Telegram chat ID. |
| `CHAT_SECRET`      | ✅ | Same value as `VITE_CHAT_SECRET` in the web app. Needed to decrypt `enc:` messages so the preview shown in Telegram is plaintext. |
| `LOCATION`         | optional | Weather city, e.g. `London,UK` or `Tokyo,Japan`. Defaults to `Ghaziabad,UP,India`. |
| `ADMIN_DISPLAY_NAME` | optional | Display name used in `public.user_presence` to detect online state. Defaults to `Bleh`. |

### Diagnostic commands (send to the forward bot in Telegram)

| Command | Effect |
|---------|--------|
| `/ping`    | Replies `pong` + uptime — confirms the process is alive. |
| `/status`  | Dumps env status, session flag, admin-online check. |
| `/test`    | Forces a notification right now (weather + "test trigger"). |
| `/weather` | Pulls a live weather report on demand. |
| `/reset`   | Clears `session.notified` so the next real message will notify again. |

The bot also sends a **self-test on every startup**: a status line + a live weather report + the command list. If you don't see those in Telegram after a Render deploy, the bot isn't actually running — check Render logs.

### Instagram Reel Bot only

| Var | Required | Description |
|-----|----------|-------------|
| `TG_IG_BOT_TOKEN`   | ✅ | Bot #2 token. |
| `ADMIN_TG_USER_ID`  | ✅ | Your numeric Telegram user ID. Anyone else is told "Unauthorized". |

---

## 3. Deploy each bot to Render

Render's free tier works fine for both. **Each bot is its own Render service.**

1. Go to [render.com](https://render.com) → **New +** → **Background Worker**.
2. Connect your repo (or use "Public Git Repo" with this repo URL).
3. Settings:
   - **Root Directory:** `bots`
   - **Build Command:** `npm install`
   - **Start Command:**
     - Forward bot: `npm run tg-bot`
     - IG bot:      `npm run ig-bot`
   - **Instance Type:** Free
4. Click **Advanced → Add Environment Variable** and paste every variable from the table above that applies to that bot.
5. Click **Create Web Service**. First boot installs deps and starts polling.
6. Repeat 1–5 for the second bot.

Check the live logs in Render — you should see:

```
[TGFwd] ✅ Listening for new messages...
Instagram Reel Bot is running...
```

---

## 4. Keep them alive with UptimeRobot

Render's free tier sleeps a worker after ~15 min of inactivity. Workaround:

1. Sign up at [uptimerobot.com](https://uptimerobot.com) (free, 50 monitors).
2. In Render, each background worker has an internal URL — to make a pingable endpoint, the simplest trick is to redeploy as a **Web Service** instead of a Background Worker and add a tiny health route. If you keep them as Background Workers, UptimeRobot can't reach them directly.

**Recommended:** deploy as **Web Service** so the bots also expose a `GET /` returning `ok`. Both bot files already work either way — they don't bind to a port unless you add one.

Optional drop-in to keep workers awake while staying a Web Service — add to the top of each bot file:

```js
require("http").createServer((_, res) => res.end("ok")).listen(process.env.PORT || 3000);
```

Then in UptimeRobot:
- **+ Add New Monitor** → **HTTP(s)**
- URL: `https://<your-render-service>.onrender.com/`
- Interval: **5 minutes**
- Repeat for the second bot.

---

## 5. Database table used by the forward bot

A migration in this project already created:

```sql
public.bot_session (
  key TEXT PRIMARY KEY,
  notified BOOLEAN,
  last_notified_at TIMESTAMPTZ,
  last_admin_seen_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
```

Only the service role can read/write it. The forward bot uses one row keyed `tg-forward:default` to remember "already notified this conversation" across restarts.

---

## 6. Troubleshooting

| Symptom | Fix |
|---------|-----|
| `Realtime failed: CHANNEL_ERROR` | Enable Replication for `public.messages` in Supabase. |
| Bot posts cipher text instead of preview | `CHAT_SECRET` is missing or doesn't match `VITE_CHAT_SECRET`. |
| Forward bot double-notifies after a restart | Confirm the bot can reach `public.bot_session` — check logs for `loadSession error`. |
| IG bot replies "Unauthorized" to you | Your real Telegram ID doesn't match `ADMIN_TG_USER_ID`. Re-check via [@userinfobot](https://t.me/userinfobot). |
| Render free worker keeps sleeping | Switch to Web Service + add the 3-line HTTP listener above + UptimeRobot ping. |
