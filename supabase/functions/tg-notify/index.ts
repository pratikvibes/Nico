// Nico · Telegram notify (server-side)
// Triggered by an AFTER INSERT trigger on public.messages via pg_net.
// If sender is NOT admin AND admin is offline AND we haven't notified
// in the last 30 minutes -> send a "weather report" disguised ping to
// the admin's Telegram chat using the Lovable Telegram connector gateway.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const ADMIN_DISPLAY_NAME = Deno.env.get("ADMIN_DISPLAY_NAME") || "Bleh";
const LOCATION = Deno.env.get("LOCATION") || "Ghaziabad,UP,India";
const COOLDOWN_MIN = 30;
const SESSION_KEY = "tg-notify:default";

const GATEWAY = "https://connector-gateway.lovable.dev/telegram";

async function fetchWeather(): Promise<string> {
  try {
    const r = await fetch(`https://wttr.in/${encodeURIComponent(LOCATION)}?format=j1`, {
      headers: { "User-Agent": "curl/7.68.0" },
    });
    if (!r.ok) throw new Error("wttr " + r.status);
    const d = await r.json();
    const c = d.current_condition[0];
    const a = d.nearest_area[0];
    const t = d.weather[0];
    return (
      `🌤 <b>Weather Update — ${a.areaName[0].value}</b>\n\n` +
      `🌡 <b>${c.temp_C}°C</b> (feels ${c.FeelsLikeC}°C)\n` +
      `☁️ ${c.weatherDesc[0].value}\n` +
      `📊 High <b>${t.maxtempC}°C</b> · Low <b>${t.mintempC}°C</b>\n` +
      `💧 ${c.humidity}%  💨 ${c.windspeedKmph} km/h`
    );
  } catch {
    return `🌤 Weather Update — ${LOCATION.split(",")[0]}\n(couldn't fetch live data)`;
  }
}

async function sendTelegram(text: string): Promise<{ ok: boolean; status: number; body: unknown }> {
  const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
  const TELEGRAM_API_KEY = Deno.env.get("TELEGRAM_API_KEY");
  const TG_CHAT_ID = Deno.env.get("TG_CHAT_ID");
  if (!LOVABLE_API_KEY || !TELEGRAM_API_KEY || !TG_CHAT_ID) {
    return { ok: false, status: 0, body: "missing-env" };
  }
  const r = await fetch(`${GATEWAY}/sendMessage`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${LOVABLE_API_KEY}`,
      "X-Connection-Api-Key": TELEGRAM_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ chat_id: TG_CHAT_ID, text, parse_mode: "HTML", disable_web_page_preview: true }),
  });
  let body: unknown;
  try { body = await r.json(); } catch { body = await r.text(); }
  return { ok: r.ok, status: r.status, body };
}

function previewOf(content: string | null, file_type: string | null, image_url: string | null): string {
  if (file_type === "audio") return "🎤 voice message";
  if (file_type === "video") return "🎬 video";
  if (file_type === "instagram") return "📸 Instagram reel";
  if (image_url) return "🖼️ photo";
  if (!content) return "(no preview)";
  if (content.startsWith("enc:")) return "(encrypted message)";
  if (content.startsWith("__")) return "(activity)";
  return content.length > 140 ? content.slice(0, 140) + "…" : content;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  // Only the database trigger (which knows the shared secret) may invoke this.
  const NOTIFY_SECRET = Deno.env.get("TG_NOTIFY_SECRET") ?? "";
  const providedSecret = req.headers.get("x-notify-secret") ?? "";
  if (!NOTIFY_SECRET || providedSecret !== NOTIFY_SECRET) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  if (req.method !== "POST") {
    return new Response("ok", { headers: corsHeaders });
  }


  let payload: { message_id?: string; sender_id?: string; content?: string | null; file_type?: string | null; image_url?: string | null } = {};
  try { payload = await req.json(); } catch { /* ignore */ }

  const { sender_id, content, file_type, image_url } = payload;
  if (!sender_id) return new Response(JSON.stringify({ skipped: "no-sender" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

  // Look up admin's display name → user_presence
  const { data: adminPresence } = await supabase
    .from("user_presence")
    .select("is_online, last_seen_at, user_name")
    .eq("user_name", ADMIN_DISPLAY_NAME)
    .maybeSingle();

  // Resolve sender display name from auth.users via service role
  const { data: senderUser } = await supabase.auth.admin.getUserById(sender_id);
  const email = senderUser?.user?.email || "";
  const senderName = email ? (email.split("@")[0].charAt(0).toUpperCase() + email.split("@")[0].slice(1)) : "Someone";

  // Skip if sender IS admin
  if (senderName.toLowerCase() === ADMIN_DISPLAY_NAME.toLowerCase()) {
    return new Response(JSON.stringify({ skipped: "sender-is-admin" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // Skip if admin is online and was seen in the last 60 seconds
  const lastSeen = adminPresence?.last_seen_at ? new Date(adminPresence.last_seen_at).getTime() : 0;
  const onlineRecently = adminPresence?.is_online && (Date.now() - lastSeen) < 60_000;
  if (onlineRecently) {
    return new Response(JSON.stringify({ skipped: "admin-online" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // Cooldown via bot_session
  const { data: session } = await supabase
    .from("bot_session")
    .select("notified, last_notified_at")
    .eq("key", SESSION_KEY)
    .maybeSingle();

  const lastNotified = session?.last_notified_at ? new Date(session.last_notified_at).getTime() : 0;
  const cooledDown = (Date.now() - lastNotified) > COOLDOWN_MIN * 60_000;
  if (session?.notified && !cooledDown) {
    return new Response(JSON.stringify({ skipped: "cooldown" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // Send pure weather report — no extra header / no app-related text
  const text = await fetchWeather();

  const sent = await sendTelegram(text);

  await supabase.from("bot_session").upsert({
    key: SESSION_KEY,
    notified: true,
    last_notified_at: new Date().toISOString(),
  }, { onConflict: "key" });

  return new Response(JSON.stringify({ sent: sent.ok, status: sent.status }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
