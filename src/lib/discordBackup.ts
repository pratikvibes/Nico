// ─── Discord Backup Utility for Nico Chat ────────────────────────────────────
import type { Database as DB } from "@/integrations/supabase/types";

type Message  = DB["public"]["Tables"]["messages"]["Row"];
type Reaction = DB["public"]["Tables"]["message_reactions"]["Row"];

// The Discord webhook URL is a server-only secret. All posts are relayed through
// the authenticated `discord-relay` edge function so it never ships in the bundle.
import { supabase } from "@/integrations/supabase/client";

const AVATARS: Record<string, string> = {
  Bruh: "https://pratik-insta-api.vercel.app/user2",
  Bleh: "https://pratik-insta-api.vercel.app/user1",
};
const FALLBACK_AVATAR = "https://cdn.discordapp.com/embed/avatars/0.png";

const COLOR = {
  text:   0x7c3aed, image:  0x3b82f6, video:  0x06b6d4,
  audio:  0x22c55e, file:   0xf97316, game:   0xfbbf24,
  call:   0x10b981, hidden: 0x6b7280, header: 0xef4444,
  done:   0x22c55e, empty:  0x374151,
};

const tsLong  = (iso: string) => `<t:${Math.floor(new Date(iso).getTime() / 1000)}:F>`;
const tsShort = (iso: string) => `<t:${Math.floor(new Date(iso).getTime() / 1000)}:t>`;
const trunc   = (s: string, max = 900) => s.length > max ? s.slice(0, max) + "…" : s;
const esc     = (s: string) => s.replace(/([*_`~>|\\])/g, "\\$1");

const FILE_EMOJI: Record<string, string> = {
  image: "🖼️", gif: "🎞️", sticker: "✨", video: "🎬", audio: "🎵",
  pdf: "📄", doc: "📝", xls: "📊", ppt: "📋", zip: "🗜️",
  html: "🌐", txt: "📃", code: "💻", file: "📁", text: "💬",
};
const fe = (t: string) => FILE_EMOJI[t] ?? "📁";

const resolveFileType = (msg: Message): string => {
  if (msg.file_type) return msg.file_type;
  if (!msg.image_url) return "text";
  const u = msg.image_url.toLowerCase();
  if (/\.(mp4|webm|mov|avi)/.test(u))                               return "video";
  if (/\.(mp3|wav|ogg|m4a|aac)/.test(u))                            return "audio";
  if (/\.pdf$/.test(u))                                              return "pdf";
  if (/\.(doc|docx)$/.test(u))                                       return "doc";
  if (/\.(xls|xlsx|csv)$/.test(u))                                   return "xls";
  if (/\.(ppt|pptx)$/.test(u))                                       return "ppt";
  if (/\.(zip|rar|7z|tar|gz)$/.test(u))                              return "zip";
  if (/\.(html|htm)$/.test(u))                                       return "html";
  if (/\.txt$/.test(u))                                              return "txt";
  if (/\.(js|ts|jsx|tsx|json|css|py|java|cpp|c|go|rs|php)$/.test(u)) return "code";
  return "image";
};

const isGameMsg   = (c: string | null) => !!c?.startsWith("__GAME__:");
const isLboardMsg = (c: string | null) => c === "__LEADERBOARD__";
const isCallMsg   = (c: string | null) => !!c?.startsWith("__CALL_");
const isHiddenMsg = (c: string | null) => !!c?.startsWith("||") && !!c?.endsWith("||") && (c?.length ?? 0) > 4;

interface DiscordField { name: string; value: string; inline?: boolean; }
interface DiscordEmbed {
  title?: string; description?: string; color?: number;
  fields?: DiscordField[]; footer?: { text: string; icon_url?: string };
  timestamp?: string; thumbnail?: { url: string };
  image?: { url: string }; author?: { name: string; icon_url?: string };
}
interface DiscordPayload {
  content?: string; username?: string; avatar_url?: string; embeds?: DiscordEmbed[];
}

async function post(payload: DiscordPayload): Promise<boolean> {
  try {
    const { data, error } = await supabase.functions.invoke("discord-relay", { body: payload });
    if (error || !data?.ok) { console.error("[DiscordBackup] relay failed"); return false; }
    await new Promise(r => setTimeout(r, 450));
    return true;
  } catch (e) { console.error("[DiscordBackup] error:", e); return false; }
}

function buildMsgEmbed(
  msg: Message, sender: string, reactions: Reaction[],
  userIdToName: Record<string, string>, index: number, total: number,
): DiscordEmbed {
  const ft       = resolveFileType(msg);
  const avatar   = AVATARS[sender] ?? FALLBACK_AVATAR;
  const rxns     = reactions.filter(r => r.message_id === msg.id);
  const isGame   = isGameMsg(msg.content);
  const isLboard = isLboardMsg(msg.content);
  const isCall   = isCallMsg(msg.content);
  const isHidden = isHiddenMsg(msg.content);

  let color = COLOR.text;
  if      (["image","gif","sticker"].includes(ft))                                        color = COLOR.image;
  else if (ft === "video")                                                                 color = COLOR.video;
  else if (ft === "audio")                                                                 color = COLOR.audio;
  else if (["pdf","doc","xls","ppt","zip","html","txt","code","file"].includes(ft))        color = COLOR.file;
  else if (isGame || isLboard)                                                             color = COLOR.game;
  else if (isCall)                                                                         color = COLOR.call;
  else if (isHidden)                                                                       color = COLOR.hidden;

  const lines: string[] = [];
  if      (isGame)   { lines.push(`🎮  **${msg.content!.replace("__GAME__:", "").trim().toUpperCase()}** game session started`); }
  else if (isLboard) { lines.push("🏆  Leaderboard posted"); }
  else if (isCall)   { lines.push(`📹  Video call **${msg.content!.startsWith("__CALL_STARTED__") ? "started" : "joined"}**`); }
  else if (isHidden) { lines.push(`🔒  *Hidden message:*\n> ${trunc(esc(msg.content!.slice(2, -2)), 800)}`); }
  else if (msg.content) { lines.push(trunc(esc(msg.content), 900)); }

  if (msg.image_url) lines.push(`\n${fe(ft)}  **[${ft.toUpperCase()} — View / Download](${msg.image_url})**`);
  if (msg.reply_to_id) lines.push(`\n↩️  *Reply to \`${msg.reply_to_id.slice(0, 8)}…\`*`);

  if (rxns.length > 0) {
    const grouped: Record<string, string[]> = {};
    for (const r of rxns) {
      if (!grouped[r.emoji]) grouped[r.emoji] = [];
      grouped[r.emoji].push(userIdToName[r.user_id] ?? r.user_id);
    }
    lines.push(`\n${Object.entries(grouped).map(([e, n]) => `${e} **${n.join(", ")}**`).join("  ·  ")}`);
  }
  if (msg.edited_at) lines.push(`\n✏️  *edited ${tsShort(msg.edited_at)}*`);

  const embed: DiscordEmbed = {
    description: lines.join("\n") || "*(empty)*",
    color,
    author: { name: sender, icon_url: avatar },
    footer: { text: `msg ${index + 1} / ${total}  ·  id: ${msg.id.slice(0, 8)}` },
    timestamp: msg.created_at,
  };
  if (msg.image_url && ["image","gif","sticker"].includes(ft)) embed.image = { url: msg.image_url };
  return embed;
}

// ── Public types ──────────────────────────────────────────────────────────────
export interface BackupOptions {
  trigger:        string;
  clearedBy:      string;
  messageFilter?: (msg: Message) => boolean;
  messages:       Message[];
  reactions:      Reaction[];
  userIdToName:   Record<string, string>;
  senderNames:    Record<string, string>;
  /** Called with 0–100 as backup progresses */
  onProgress?:    (percent: number, label: string) => void;
}

// ── Main backup function ──────────────────────────────────────────────────────
export async function backupToDiscord(opts: BackupOptions): Promise<boolean> {
  const { trigger, clearedBy, messageFilter, messages, reactions,
          userIdToName, senderNames, onProgress } = opts;

  const prog = (pct: number, label: string) => onProgress?.(Math.round(pct), label);


  prog(0, "Preparing backup…");
  const toBackup = messageFilter ? messages.filter(messageFilter) : [...messages];

  if (toBackup.length === 0) {
    prog(50, "Nothing to backup…");
    await post({
      username: "📦 Nico Backup",
      avatar_url: "https://cdn.discordapp.com/embed/avatars/3.png",
      embeds: [{
        title: "🗑️ Clear Triggered — Nothing to Backup",
        description: `**${esc(clearedBy)}** used \`${trigger}\` but there were no matching messages.`,
        color: COLOR.empty, timestamp: new Date().toISOString(),
      }],
    });
    prog(100, "Done");
    return true;
  }

  const sorted = [...toBackup].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
  const total = sorted.length;

  // Stats
  const stats = {
    total,
    text:    sorted.filter(m => !m.image_url && m.content && !m.content.startsWith("__") && !isHiddenMsg(m.content)).length,
    images:  sorted.filter(m => ["image","gif","sticker"].includes(resolveFileType(m))).length,
    videos:  sorted.filter(m => resolveFileType(m) === "video").length,
    audio:   sorted.filter(m => resolveFileType(m) === "audio").length,
    files:   sorted.filter(m => ["pdf","doc","xls","ppt","zip","html","txt","code","file"].includes(resolveFileType(m))).length,
    games:   sorted.filter(m => isGameMsg(m.content) || isLboardMsg(m.content)).length,
    hidden:  sorted.filter(m => isHiddenMsg(m.content)).length,
    edited:  sorted.filter(m => m.edited_at).length,
    replied: sorted.filter(m => m.reply_to_id).length,
    reacted: new Set(reactions.filter(r => sorted.some(m => m.id === r.message_id)).map(r => r.message_id)).size,
  };

  const earliest = sorted[0].created_at;
  const latest   = sorted[total - 1].created_at;

  // ── HEADER (counts as 1 step out of total+2 steps) ────────────────────────
  prog(5, "Sending backup header…");
  await post({
    username: "📦 Nico Backup",
    avatar_url: "https://cdn.discordapp.com/embed/avatars/3.png",
    content: `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n🗑️  **CHAT CLEARED**  ·  by **${esc(clearedBy)}**  ·  \`${trigger}\`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    embeds: [{
      title: `📦 Nico Chat Backup`,
      description: [
        `**Cleared by:** ${esc(clearedBy)}`,
        `**Command:** \`${trigger}\``,
        `**Time:** ${tsLong(new Date().toISOString())}`,
        `**Chat period:** ${tsShort(earliest)} → ${tsShort(latest)}`,
        "",
        "```",
        "📊  BACKUP SUMMARY",
        `├─ 💬 Text messages    ${String(stats.text).padStart(4)}`,
        `├─ 🖼️  Images / GIFs   ${String(stats.images).padStart(4)}`,
        `├─ 🎬 Videos           ${String(stats.videos).padStart(4)}`,
        `├─ 🎵 Voice / Audio    ${String(stats.audio).padStart(4)}`,
        `├─ 📄 Files / Docs     ${String(stats.files).padStart(4)}`,
        `├─ 🎮 Games            ${String(stats.games).padStart(4)}`,
        `├─ 🔒 Hidden msgs      ${String(stats.hidden).padStart(4)}`,
        `├─ ✏️  Edited           ${String(stats.edited).padStart(4)}`,
        `├─ ↩️  Replies          ${String(stats.replied).padStart(4)}`,
        `├─ 😄 Had reactions    ${String(stats.reacted).padStart(4)}`,
        `└─ 📦 TOTAL            ${String(stats.total).padStart(4)}`,
        "```",
      ].join("\n"),
      color: COLOR.header,
      timestamp: new Date().toISOString(),
      footer: { text: "Nico Chat Backup System · Messages follow below ↓" },
    }],
  });

  // ── MESSAGES — 1 webhook call per message ─────────────────────────────────
  // Progress goes from 10% → 90% across all messages
  let allOk = true;
  for (let i = 0; i < total; i++) {
    const msg    = sorted[i];
    const sender = senderNames[msg.sender_id] ?? msg.sender_id;
    const avatar = AVATARS[sender] ?? FALLBACK_AVATAR;
    const embed  = buildMsgEmbed(msg, sender, reactions, userIdToName, i, total);

    const pct   = 10 + Math.round((i / total) * 80);
    const label = total === 1
      ? `Sending message…`
      : `Sending message ${i + 1} of ${total}…`;
    prog(pct, label);

    const ok = await post({ username: sender, avatar_url: avatar, embeds: [embed] });
    if (!ok) allOk = false;
  }

  // ── FOOTER ────────────────────────────────────────────────────────────────
  prog(95, "Finishing up…");
  await post({
    username: "📦 Nico Backup",
    avatar_url: "https://cdn.discordapp.com/embed/avatars/3.png",
    embeds: [{
      description: `✅  **Backup complete** — **${total}** messages archived.\nTriggered by \`${trigger}\` from **${esc(clearedBy)}**.\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
      color: COLOR.done,
      timestamp: new Date().toISOString(),
      footer: { text: "Nico Chat Backup System" },
    }],
  });

  prog(100, "Backup complete ✓");
  return allOk;
}

// ── makeBackupOpts ────────────────────────────────────────────────────────────
export function makeBackupOpts(params: {
  trigger:          string;
  clearedBy:        string;
  messages:         Message[];
  reactions:        Reaction[];
  userId:           string;
  userDisplayName:  string;
  otherDisplayName: string;
  messageFilter?:   (msg: Message) => boolean;
  onProgress?:      (percent: number, label: string) => void;
}): BackupOptions {
  const { trigger, clearedBy, messages, reactions,
          userId, userDisplayName, otherDisplayName,
          messageFilter, onProgress } = params;

  const userIdToName: Record<string, string> = {};
  const senderNames:  Record<string, string> = {};

  for (const m of messages) {
    const name = m.sender_id === userId ? userDisplayName : otherDisplayName;
    userIdToName[m.sender_id] = name;
    senderNames[m.sender_id]  = name;
  }
  for (const r of reactions) {
    userIdToName[r.user_id] = r.user_id === userId ? userDisplayName : otherDisplayName;
  }

  return { trigger, clearedBy, messages, reactions, userIdToName, senderNames, messageFilter, onProgress };
}
