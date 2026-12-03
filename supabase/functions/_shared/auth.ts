// Shared auth + URL-safety helpers for edge functions.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * Verifies the caller's Supabase JWT from the Authorization header.
 * Returns the authenticated user, or null when the token is missing/invalid.
 */
export async function getAuthedUser(req: Request) {
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
  );
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user;
}

/**
 * Only allow server-side fetches of media that lives in this project's own
 * Supabase Storage. Blocks the function being used as an open URL proxy.
 */
export function isAllowedMediaUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;

  const projectHost = (() => {
    try {
      return new URL(Deno.env.get("SUPABASE_URL")!).hostname;
    } catch {
      return "";
    }
  })();

  if (!projectHost || u.hostname !== projectHost) return false;
  return u.pathname.startsWith("/storage/v1/object/");
}

export const unauthorized = (corsHeaders: Record<string, string>) =>
  new Response(JSON.stringify({ error: "Unauthorized" }), {
    status: 401,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
