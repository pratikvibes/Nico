// Discord Media Router — uploads media as RAW attachments to dedicated channel webhooks.
// No embeds around the file: Discord natively renders images / videos / audio players from the attachment.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { getAuthedUser, isAllowedMediaUrl, unauthorized } from "../_shared/auth.ts";

const HOOKS = {
  photos: Deno.env.get("DISCORD_WEBHOOK_PHOTOS") ?? "",
  videos: Deno.env.get("DISCORD_WEBHOOK_VIDEOS") ?? "",
  audio:  Deno.env.get("DISCORD_WEBHOOK_AUDIO")  ?? "",
  files:  Deno.env.get("DISCORD_WEBHOOK_FILES")  ?? "",
};

interface Payload {
  sender: string;
  sender_avatar: string | null;
  content: string | null;
  image_url: string | null;
  file_type: string | null;
  reply_to_content?: string | null;
  reply_to_sender?: string | null;
  timestamp: string;
}

// Discord free-tier webhook upload limit (confirmed 2026): 25 MB
const DISCORD_MAX_BYTES = 25 * 1024 * 1024;

function pickHook(ft: string | null): { url: string; kind: "photo" | "video" | "audio" | "file" } | null {
  const t = (ft ?? "").toLowerCase();
  if (["image", "gif", "sticker", "spoiler"].includes(t)) return { url: HOOKS.photos, kind: "photo" };
  if (t === "video")                                        return { url: HOOKS.videos, kind: "video" };
  if (t === "audio")                                        return { url: HOOKS.audio,  kind: "audio" };
  if (["pdf","doc","xls","ppt","zip","html","txt","code","file"].includes(t)) return { url: HOOKS.files, kind: "file" };
  return null;
}

function guessContentType(url: string, ft: string | null): string {
  const u = url.toLowerCase().split("?")[0];
  if (u.endsWith(".mp4"))  return "video/mp4";
  if (u.endsWith(".webm")) return "video/webm";
  if (u.endsWith(".mov"))  return "video/quicktime";
  if (u.endsWith(".mp3"))  return "audio/mpeg";
  if (u.endsWith(".wav"))  return "audio/wav";
  if (u.endsWith(".ogg"))  return "audio/ogg";
  if (u.endsWith(".m4a"))  return "audio/mp4";
  if (u.endsWith(".gif"))  return "image/gif";
  if (u.endsWith(".png"))  return "image/png";
  if (u.endsWith(".jpg") || u.endsWith(".jpeg")) return "image/jpeg";
  if (u.endsWith(".webp")) return "image/webp";
  if (u.endsWith(".pdf"))  return "application/pdf";
  const t = (ft ?? "").toLowerCase();
  if (t === "video") return "video/mp4";
  if (t === "audio") return "audio/mpeg";
  if (t === "gif")   return "image/gif";
  if (t === "image" || t === "sticker") return "image/png";
  return "application/octet-stream";
}

function guessFilename(url: string, ft: string | null): string {
  const raw = url.split("?")[0].split("/").pop() || "media";
  if (raw.includes(".")) return raw;
  const ext: Record<string, string> = {
    video: "mp4", audio: "mp3", gif: "gif",
    image: "png", sticker: "png", pdf: "pdf",
  };
  return `${raw}.${ext[(ft ?? "").toLowerCase()] ?? "bin"}`;
}

async function postWithFile(hookUrl: string, payload: unknown, fileBytes: ArrayBuffer, filename: string, contentType: string): Promise<{ ok: boolean; status: number; body: string }> {
  const form = new FormData();
  form.append("payload_json", JSON.stringify(payload));
  form.append("files[0]", new Blob([fileBytes], { type: contentType }), filename);
  const res = await fetch(hookUrl, { method: "POST", body: form });
  if (res.status === 429) {
    const j = await res.json().catch(() => ({ retry_after: 1 }));
    await new Promise((r) => setTimeout(r, (j.retry_after ?? 1) * 1000 + 200));
    return postWithFile(hookUrl, payload, fileBytes, filename, contentType);
  }
  const body = await res.text().catch(() => "");
  return { ok: res.ok, status: res.status, body };
}

async function postJson(hookUrl: string, body: unknown): Promise<{ ok: boolean; status: number; body: string }> {
  const res = await fetch(hookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 429) {
    const j = await res.json().catch(() => ({ retry_after: 1 }));
    await new Promise((r) => setTimeout(r, (j.retry_after ?? 1) * 1000 + 200));
    return postJson(hookUrl, body);
  }
  const text = await res.text().catch(() => "");
  return { ok: res.ok, status: res.status, body: text };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  // Only signed-in users may relay to Discord.
  const user = await getAuthedUser(req);
  if (!user) return unauthorized(corsHeaders);

  try {
    const p = (await req.json()) as Payload;
    if (!p?.image_url) {
      return new Response(JSON.stringify({ ok: false, reason: "no media" }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    // SSRF guard: only fetch media from this project's own storage.
    if (!isAllowedMediaUrl(p.image_url)) {
      return new Response(JSON.stringify({ ok: false, reason: "media url not allowed" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const hook = pickHook(p.file_type);
    if (!hook || !hook.url) {
      return new Response(JSON.stringify({ ok: false, reason: `no webhook for ${p.file_type}` }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Small text prefix (caption / reply) so context is preserved above the raw attachment
    const contentLines: string[] = [];
    if (p.reply_to_sender) {
      contentLines.push(`↩️ replying to **${p.reply_to_sender}**${p.reply_to_content ? `: ${p.reply_to_content.slice(0, 140)}` : ""}`);
    }
    if (p.content) contentLines.push(p.content);
    const contentText = contentLines.join("\n").slice(0, 1900) || undefined;

    // Try to fetch and upload as a real Discord attachment (no embed wrapping — Discord renders it natively)
    let uploadResult: { ok: boolean; status: number; body: string; reason?: string } = { ok: false, status: 0, body: "", reason: "not attempted" };
    let fetchReason = "";
    let sizeBytes = 0;
    try {
      const fileRes = await fetch(p.image_url);
      if (!fileRes.ok) {
        fetchReason = `source fetch failed HTTP ${fileRes.status}`;
      } else {
        const fileBytes = await fileRes.arrayBuffer();
        sizeBytes = fileBytes.byteLength;
        if (sizeBytes > DISCORD_MAX_BYTES) {
          fetchReason = `file ${sizeBytes} bytes > 25MB limit`;
        } else {
          const ct = fileRes.headers.get("content-type") || guessContentType(p.image_url, p.file_type);
          const filename = guessFilename(p.image_url, p.file_type);
          const payload = {
            username: p.sender,
            avatar_url: p.sender_avatar ?? undefined,
            content: contentText,
            allowed_mentions: { parse: [] as string[] },
          };
          uploadResult = await postWithFile(hook.url, payload, fileBytes, filename, ct);
        }
      }
    } catch (e) {
      fetchReason = `source fetch threw: ${String(e)}`;
    }

    // Fallback: link only (so Discord at least logs the message)
    if (!uploadResult.ok) {
      const linkBody = {
        username: p.sender,
        avatar_url: p.sender_avatar ?? undefined,
        content: `${contentText ? contentText + "\n" : ""}🔗 ${p.image_url}\n_(fallback — upload skipped: ${fetchReason || `HTTP ${uploadResult.status}`})_`.slice(0, 1900),
        allowed_mentions: { parse: [] as string[] },
      };
      const link = await postJson(hook.url, linkBody);
      return new Response(JSON.stringify({
        ok: link.ok,
        mode: "link-fallback",
        kind: hook.kind,
        size_bytes: sizeBytes,
        upload_status: uploadResult.status,
        upload_body: uploadResult.body?.slice(0, 400),
        fetch_reason: fetchReason,
        link_status: link.status,
        link_body: link.body?.slice(0, 400),
      }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({
      ok: true,
      mode: "attachment",
      kind: hook.kind,
      size_bytes: sizeBytes,
    }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
