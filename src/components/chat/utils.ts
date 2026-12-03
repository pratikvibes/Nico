import { EMOJI_REGEX, EMOJI_RAIN_TRIGGERS, MEME_TRIGGERS } from "./constants";

export const isEmojiOnly = (text: string | null): boolean => {
  if (!text) return false;
  return EMOJI_REGEX.test(text.trim());
};

export const detectFileType = (file: File): string => {
  // Media types by MIME
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  // Document types by MIME
  if (file.type === "application/pdf") return "pdf";
  if (file.type === "application/msword" || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "doc";
  if (file.type === "application/vnd.ms-excel" || file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") return "xls";
  if (file.type === "application/vnd.ms-powerpoint" || file.type === "application/vnd.openxmlformats-officedocument.presentationml.presentation") return "ppt";
  if (file.type === "application/zip" || file.type === "application/x-zip-compressed" || file.type === "application/x-7z-compressed" || file.type === "application/x-rar-compressed") return "zip";
  if (file.type === "text/html") return "html";
  if (file.type === "text/plain") return "txt";
  if (file.type === "text/javascript" || file.type === "application/javascript" || file.type === "application/json" || file.type === "text/css") return "code";
  // Fallback: check file extension (handles Android gallery images with empty file.type)
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (["jpg","jpeg","png","gif","webp","bmp","svg","heic","heif","avif","tiff"].includes(ext)) return "image";
  if (["mp4","mov","avi","mkv","webm","m4v","3gp","wmv"].includes(ext)) return "video";
  if (["mp3","wav","ogg","m4a","aac","flac","opus","webm"].includes(ext)) return "audio";
  if (ext === "pdf") return "pdf";
  if (["doc","docx"].includes(ext)) return "doc";
  if (["xls","xlsx"].includes(ext)) return "xls";
  if (["ppt","pptx"].includes(ext)) return "ppt";
  if (["zip","7z","rar","gz","tar"].includes(ext)) return "zip";
  if (ext === "txt") return "txt";
  if (["js","ts","json","css","html","htm","py","java","cpp","c","cs","php","rb","go","rs"].includes(ext)) return "code";
  return "file";
};

export const detectFileTypeFromUrl = (url: string): string => {
  const lower = url.toLowerCase();
  if (/\.(mp4|webm|mov|avi)/.test(lower)) return "video";
  if (/\.(mp3|wav|ogg|m4a|aac)/.test(lower)) return "audio";
  if (/\.pdf$/.test(lower)) return "pdf";
  if (/\.(doc|docx)$/.test(lower)) return "doc";
  if (/\.(xls|xlsx|csv)$/.test(lower)) return "xls";
  if (/\.(ppt|pptx)$/.test(lower)) return "ppt";
  if (/\.(zip|rar|7z|tar|gz)$/.test(lower)) return "zip";
  if (/\.(html|htm)$/.test(lower)) return "html";
  if (/\.txt$/.test(lower)) return "txt";
  if (/\.(js|ts|jsx|tsx|json|css|scss|py|java|cpp|c|go|rs|php)$/.test(lower)) return "code";
  return "image";
};

export const isFullInvisibleMessage = (content: string | null): boolean => {
  if (!content) return false;
  return content.startsWith("||") && content.endsWith("||") && content.length > 4 && !content.slice(2, -2).includes("||");
};

export const getInvisibleContent = (content: string): string => content.slice(2, -2);

export const hasInlineInvisible = (content: string | null): boolean => {
  if (!content) return false;
  return /\|\|([^|]+)\|\|/.test(content);
};

export const detectEmojiRain = (text: string): string | null => {
  for (const emoji of Object.keys(EMOJI_RAIN_TRIGGERS)) {
    if (text.includes(emoji)) return emoji;
  }
  return null;
};

export const detectMemeTrigger = (text: string): string | null => {
  const lower = text.toLowerCase();
  for (const trigger of MEME_TRIGGERS) {
    if (lower.includes(trigger)) return trigger;
  }
  return null;
};

export const isGameMessage = (content: string | null): boolean => {
  if (!content) return false;
  return content.startsWith("__GAME__:") || content === "__LEADERBOARD__";
};

export const isCallMessage = (content: string | null): boolean => {
  if (!content) return false;
  return content.startsWith("__CALL_STARTED__:") || content.startsWith("__CALL_ACCEPTED__:");
};

export const getGameType = (content: string): string => content.replace("__GAME__:", "").trim();

export const extractYouTubeInfo = (url: string): { id: string; isShort: boolean } | null => {
  try {
    const u = new URL(url);
    if (u.hostname === "youtu.be") return { id: u.pathname.slice(1).split("?")[0], isShort: false };
    if (u.hostname.includes("youtube.com")) {
      if (u.pathname === "/watch") { const v = u.searchParams.get("v"); return v ? { id: v, isShort: false } : null; }
      const shortMatch = u.pathname.match(/^\/(shorts)\/([^/?]+)/);
      if (shortMatch) return { id: shortMatch[2], isShort: true };
      const embedMatch = u.pathname.match(/^\/(embed|v)\/([^/?]+)/);
      if (embedMatch) return { id: embedMatch[2], isShort: false };
    }
  } catch {}
  return null;
};

export const extractYouTubeId = (url: string): string | null => extractYouTubeInfo(url)?.id ?? null;

export const extractInstagramInfo = (url: string): { id: string; kind: "reel" | "p" | "tv" } | null => {
  try {
    const u = new URL(url);
    if (!u.hostname.includes("instagram.com")) return null;
    const m = u.pathname.match(/^\/(reel|reels|p|tv)\/([^/?]+)/);
    if (!m) return null;
    const kind = m[1] === "reels" ? "reel" : (m[1] as "reel" | "p" | "tv");
    return { id: m[2], kind };
  } catch { return null; }
};

export const isInstagramUrl = (url: string) => !!extractInstagramInfo(url);

export const isSpotifyUrl = (url: string): boolean => {
  try { const u = new URL(url); return u.hostname === "open.spotify.com" || u.hostname === "spotify.link"; }
  catch { return false; }
};

export const getSpotifyEmbedUrl = (url: string): string | null => {
  try {
    const u = new URL(url);
    if (u.hostname !== "open.spotify.com") return null;
    if (!/^\/(track|album|playlist|episode|show)\//.test(u.pathname)) return null;
    return `https://open.spotify.com/embed${u.pathname}?utm_source=generator&theme=0`;
  } catch { return null; }
};

export const isAppleMusicUrl = (url: string): boolean => {
  try { const u = new URL(url); return u.hostname.includes("music.apple.com"); }
  catch { return false; }
};

export const getAppleMusicEmbedUrl = (url: string): string | null => {
  try {
    const u = new URL(url);
    if (!u.hostname.includes("music.apple.com")) return null;
    return url.replace("music.apple.com", "embed.music.apple.com");
  } catch { return null; }
};
