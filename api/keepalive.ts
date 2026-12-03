// Vercel serverless function — GET|POST /api/keepalive
// Daily "touch" so a free-tier Supabase project never auto-pauses.
//
// What it does: calls the SQL function public.keepalive_ping() through
// Supabase's REST API. That function stores ONE row per UTC day in
// public.keepalive_pings and keeps only the newest 10 rows (older ones are
// deleted automatically by a trigger when a new day is added).
//
// Scheduled by Vercel Cron (see vercel.json → "crons"), once a day.
//
// Environment variables (Vercel → Project → Settings → Environment Variables):
//   VITE_SUPABASE_URL              = https://<project-ref>.supabase.co
//   VITE_SUPABASE_PUBLISHABLE_KEY  = <anon / publishable key>
//   CRON_SECRET                    = <any long random string>  (recommended)
//                                    When set, Vercel Cron automatically sends it as
//                                    "Authorization: Bearer <CRON_SECRET>" and every
//                                    other caller gets 401.

export const config = { runtime: "nodejs" };

export default async function handler(req: any, res: any) {
  if (req.method && req.method !== "GET" && req.method !== "POST") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const auth: string = req.headers?.authorization ?? "";
    if (auth !== `Bearer ${cronSecret}`) {
      res.status(401).json({ ok: false, error: "Unauthorized" });
      return;
    }
  }

  const url = (
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ""
  ).replace(/\/$/, "");
  const anonKey =
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    "";

  if (!url || !anonKey) {
    res.status(500).json({ ok: false, error: "Supabase URL / anon key not configured" });
    return;
  }

  const ua: string = String(req.headers?.["user-agent"] ?? "");
  const source = ua.includes("vercel-cron") ? "vercel-cron" : "manual";

  try {
    const r = await fetch(`${url}/rest/v1/rpc/keepalive_ping`, {
      method: "POST",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_source: source }),
      signal: AbortSignal.timeout(10000),
    });

    const text = await r.text();
    if (!r.ok) {
      console.error("[keepalive] Supabase responded", r.status, text);
      res.status(502).json({ ok: false, status: r.status, detail: text.slice(0, 300) });
      return;
    }
    res.status(200).json(JSON.parse(text));
  } catch (err) {
    console.error("[keepalive] failed", err);
    res.status(502).json({ ok: false, error: "Could not reach Supabase" });
  }
}
