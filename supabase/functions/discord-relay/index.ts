// Authenticated relay for the general Discord webhook.
// Keeps DISCORD_WEBHOOK_URL server-side so it never ships in the client bundle.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { getAuthedUser, unauthorized } from "../_shared/auth.ts";

const WEBHOOK = Deno.env.get("DISCORD_WEBHOOK_URL") ?? "";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const user = await getAuthedUser(req);
  if (!user) return unauthorized(corsHeaders);

  if (!WEBHOOK) {
    return new Response(JSON.stringify({ ok: false, reason: "no DISCORD_WEBHOOK_URL" }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const payload = await req.json();
    // Only forward the known-safe embed/message shape.
    const safe = {
      content: typeof payload?.content === "string" ? payload.content.slice(0, 1900) : undefined,
      username: typeof payload?.username === "string" ? payload.username.slice(0, 80) : undefined,
      avatar_url: typeof payload?.avatar_url === "string" ? payload.avatar_url : undefined,
      embeds: Array.isArray(payload?.embeds) ? payload.embeds.slice(0, 10) : undefined,
      allowed_mentions: { parse: [] as string[] },
    };

    const post = async (): Promise<Response> => {
      const res = await fetch(WEBHOOK, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(safe),
      });
      if (res.status === 429) {
        const j = await res.json().catch(() => ({ retry_after: 1 }));
        await new Promise((r) => setTimeout(r, (j.retry_after ?? 1) * 1000 + 200));
        return post();
      }
      return res;
    };

    const res = await post();
    return new Response(JSON.stringify({ ok: res.ok, status: res.status }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e) }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
