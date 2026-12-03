// Serves the chat encryption secret ONLY to authenticated users.
// The secret lives in the server environment (CHAT_SECRET) and is never
// baked into the public client bundle.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { getAuthedUser, unauthorized } from "../_shared/auth.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const user = await getAuthedUser(req);
  if (!user) return unauthorized(corsHeaders);

  const secret = Deno.env.get("CHAT_SECRET") ?? "";
  return new Response(JSON.stringify({ secret }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
