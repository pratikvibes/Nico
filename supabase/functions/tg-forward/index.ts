// Forward a chat-message notification to a user's self-hosted Telegram bot
// (running on Render or similar). Designed to be called from the sender's
// client right after they insert a message, so the *recipient* gets pinged
// even when they're offline.
//
// The recipient's webhook URL + shared secret are stored in
// public.user_notify_prefs (one row per recipient display name).
//
// Request body: { recipient: string, sender: string, preview: string, kind?: string }
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getAuthedUser, unauthorized } from "../_shared/auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: corsHeaders });

  // Require a real signed-in caller.
  const authedUser = await getAuthedUser(req);
  if (!authedUser) return unauthorized(corsHeaders);

  try {
    const { recipient, preview, kind } = await req.json();
    if (!recipient || typeof recipient !== "string") {
      return new Response(JSON.stringify({ error: "recipient required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Derive the sender server-side from the verified user — never trust the client.
    const email = authedUser.email ?? "";
    const local = email.split("@")[0] ?? "";
    const sender = local ? local.charAt(0).toUpperCase() + local.slice(1) : "Someone";


    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data: pref } = await supabase
      .from("user_notify_prefs")
      .select("tg_webhook_url, shared_secret, enabled")
      .eq("user_name", recipient)
      .maybeSingle();

    if (!pref?.enabled || !pref?.tg_webhook_url) {
      return new Response(JSON.stringify({ ok: true, skipped: "no-pref" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // POST as a "weather-update" shaped payload (innocuous) per user request.
    const payload = {
      type: "weather.update",
      city: sender || "Unknown",
      conditions: kind || "message",
      forecast: (preview || "").slice(0, 300),
      ts: new Date().toISOString(),
    };

    const resp = await fetch(pref.tg_webhook_url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(pref.shared_secret ? { "X-Forward-Secret": pref.shared_secret } : {}),
      },
      body: JSON.stringify(payload),
    });

    return new Response(JSON.stringify({ ok: resp.ok, status: resp.status }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "unknown" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
