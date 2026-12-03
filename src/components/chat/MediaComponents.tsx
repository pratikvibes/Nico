import { useState, useEffect, useRef, useMemo } from "react";
import {
  Play, Pause, Database, Volume2,
  FileText, FileSpreadsheet, FileCode, FileArchive, File as FileIcon,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { X, CornerUpLeft, Download, ChevronLeft, ChevronRight } from "lucide-react";
import {
  Command, Trash2, Gamepad2, Trophy, Swords, Clock, Film,
  UserX, UserCheck, VolumeX, Hash, Sparkles, ImageIcon, type LucideIcon,
} from "lucide-react";
import type { Message } from "./types";
import { supabase } from "@/integrations/supabase/client";
import { YouTubeEmbed } from "./YouTubeEmbed";
import { InstagramEmbed } from "./InstagramEmbed";
import { PinterestEmbed, isPinterestUrl } from "./PinterestEmbed";
import { extractYouTubeId, isInstagramUrl, isSpotifyUrl, isAppleMusicUrl, detectFileTypeFromUrl } from "./utils";
import { SpotifyCard, AppleMusicCard } from "./MusicCard";
import { LinkPreviewCard } from "./LinkPreview";
import { URL_REGEX, URL_TEST, SLASH_COMMANDS, ADMIN_SLASH_COMMANDS, AI_COMMANDS } from "./constants";
import type { MessageRow } from "./types";

// ─── @ai Mention Highlighting ─────────────────────────────────────────────────
// Renders "@ai" / "@ai-image" mentions in red text, WhatsApp-mention style.
export const MENTION_REGEX = /(@ai(?:-image)?\b)/gi;
export const MENTION_TEST = /^@ai(?:-image)?$/i;
export const MENTION_CLASS = "text-white font-bold underline decoration-white/40 underline-offset-2";
// ─── Markdown rendering disabled ──────────────────────────────────────────────
// Previously **bold**/*italic*/`code` markers were parsed and styled, but the
// regex-based splitting misfired on ordinary text (stray asterisks, code-like
// snippets, etc.), showing mangled output. Messages now render exactly as sent.
const MARKDOWN_SPLIT_REGEX = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
export const renderMarkdown = (text: string, keyPrefix: string | number = "md"): React.ReactNode => {
  // Markdown parsing removed: show messages exactly as typed/sent, including
  // any literal **, *, or ` characters.
  return text;
};

export const renderWithMention = (text: string, key?: string | number): React.ReactNode => {
  if (!MENTION_TEST.test(text) && !text.match(MENTION_REGEX)) return <span key={key}>{renderMarkdown(text, key ?? "m")}</span>;
  const segments = text.split(MENTION_REGEX);
  return (
    <span key={key}>
      {segments.map((seg, i) =>
        MENTION_TEST.test(seg) ? (
          <span key={i} className={MENTION_CLASS}>{seg}</span>
        ) : (
          <span key={i}>{renderMarkdown(seg, i)}</span>
        )
      )}
    </span>
  );
};

// ─── Inline Invisible Text Renderer ──────────────────────────────────────────
export const InlineInvisibleText = ({ text, msgId, revealedParts, onRevealPart }: {
  text: string;
  msgId: string;
  revealedParts: Set<string>;
  onRevealPart: (key: string) => void;
}) => {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let matchIndex = 0;
  const regex = /\|\|([^|]+)\|\|/g;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const plainText = text.slice(lastIndex, match.index);
      const urlParts = plainText.split(URL_REGEX);
      urlParts.forEach((part, i) => {
        if (URL_TEST.test(part)) {
          parts.push(<a key={`url-${lastIndex}-${i}`} href={part} target="_blank" rel="noopener noreferrer" className="text-white underline decoration-white/40 hover:decoration-white transition-colors">{part}</a>);
        } else {
          parts.push(<span key={`plain-${lastIndex}-${i}`}>{part}</span>);
        }
      });
    }
    const partKey = `${msgId}-invis-${matchIndex}`;
    const isRevealed = revealedParts.has(partKey);
    parts.push(
      <span
        key={partKey}
        className={`cursor-pointer rounded px-0.5 transition-all duration-300 ${isRevealed ? "bg-white/10" : "bg-white/10 blur-sm select-none"}`}
        onClick={(e) => { e.stopPropagation(); onRevealPart(partKey); }}
        title={isRevealed ? "Click to hide" : "Tap to reveal"}
      >
        {isRevealed ? match[1] : "▓▓▓▓▓"}
      </span>
    );
    lastIndex = match.index + match[0].length;
    matchIndex++;
  }

  if (lastIndex < text.length) {
    const remaining = text.slice(lastIndex);
    const urlParts = remaining.split(URL_REGEX);
    urlParts.forEach((part, i) => {
      if (URL_TEST.test(part)) {
        parts.push(<a key={`url-end-${i}`} href={part} target="_blank" rel="noopener noreferrer" className="text-blue-400 underline hover:brightness-125">{part}</a>);
      } else {
        parts.push(<span key={`plain-end-${i}`}>{part}</span>);
      }
    });
  }

  return <>{parts}</>;
};

// ─── LinkifyText ──────────────────────────────────────────────────────────────
export const LinkifyText = ({ text, isMine = false, createdAt }: { text: string; isMine?: boolean; createdAt?: string }) => {
  const parts = text.split(URL_REGEX);
  const isRichEmbed = (p: string) => URL_TEST.test(p) && (extractYouTubeId(p) || isInstagramUrl(p) || isSpotifyUrl(p) || isAppleMusicUrl(p) || isPinterestUrl(p));
  const embedUrls = parts.filter(isRichEmbed);
  if (embedUrls.length > 0 && parts.filter(p => p.trim()).length === embedUrls.length) {
    let igRendered = false;
    return (
      <span>
        {parts.map((part, i) => {
          if (!URL_TEST.test(part)) return <span key={i}>{part}</span>;
          if (extractYouTubeId(part)) return <YouTubeEmbed key={i} url={part} isMine={isMine} createdAt={createdAt} />;
          if (isInstagramUrl(part)) {
            if (igRendered) return null;
            igRendered = true;
            return <InstagramEmbed key={i} url={part} isMine={isMine} createdAt={createdAt} />;
          }
          if (isSpotifyUrl(part)) return <SpotifyCard key={i} url={part} />;
          if (isAppleMusicUrl(part)) return <AppleMusicCard key={i} url={part} />;
          if (isPinterestUrl(part)) return <PinterestEmbed key={i} url={part} isMine={isMine} createdAt={createdAt} />;
          return renderWithMention(part, i);
        })}
      </span>
    );
  }
  let igRenderedInline = false;
  return (
    <span style={{ overflowWrap: "break-word", wordBreak: "break-word" }}>
      {parts.map((part, i) => {
        if (URL_TEST.test(part)) {
          if (extractYouTubeId(part)) return <YouTubeEmbed key={i} url={part} isMine={isMine} createdAt={createdAt} />;
          if (isInstagramUrl(part)) {
            if (igRenderedInline) return <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-white underline decoration-white/40 hover:decoration-white transition-colors break-all">{part}</a>;
            igRenderedInline = true;
            return <InstagramEmbed key={i} url={part} isMine={isMine} createdAt={createdAt} />;
          }
          if (isSpotifyUrl(part)) return <SpotifyCard key={i} url={part} />;
          if (isAppleMusicUrl(part)) return <AppleMusicCard key={i} url={part} />;
          if (isPinterestUrl(part)) return <PinterestEmbed key={i} url={part} isMine={isMine} createdAt={createdAt} />;
          return <LinkPreviewCard key={i} url={part} />;
        }
        return renderWithMention(part, i);
      })}
    </span>
  );
};

// ─── Storage Indicator ────────────────────────────────────────────────────────
export const StorageIndicator = ({ inline = false }: { inline?: boolean }) => {
  const [storageData, setStorageData] = useState<{
    totalMB: number; textCount: number; textMB: number;
    photoCount: number; photoMB: number; videoCount: number; videoMB: number;
    audioCount: number; audioMB: number; fileCount: number; fileMB: number;
  } | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const channelId = useRef(`storage-rt-${Math.random().toString(36).slice(2)}`);

  useEffect(() => {
    const fetchStorage = async () => {
      try {
        const { data: msgs } = await supabase.from("messages").select("content, file_type, image_url");
        let photoSize = 0, videoSize = 0, audioSize = 0, fileSize = 0;
        let photoCount = 0, videoCount = 0, audioCount = 0, fileCount = 0;
        let textCount = 0, textSize = 0;
        if (msgs) {
          for (const m of msgs as MessageRow[]) {
            if (m.content) { textCount++; textSize += new Blob([m.content]).size; }
            if (m.image_url) {
              const ft = m.file_type || detectFileTypeFromUrl(m.image_url);
              if (ft === "video") { videoCount++; videoSize += 5 * 1024 * 1024; }
              else if (ft === "audio") { audioCount++; audioSize += 1 * 1024 * 1024; }
              else if (["pdf", "doc", "xls", "ppt", "zip", "html", "txt", "code", "file"].includes(ft)) { fileCount++; fileSize += 1 * 1024 * 1024; }
              else { photoCount++; photoSize += 500 * 1024; }
            }
          }
        }
        const totalBytes = textSize + photoSize + videoSize + audioSize + fileSize;
        setStorageData({ totalMB: totalBytes / (1024 * 1024), textCount, textMB: textSize / (1024 * 1024), photoCount, photoMB: photoSize / (1024 * 1024), videoCount, videoMB: videoSize / (1024 * 1024), audioCount, audioMB: audioSize / (1024 * 1024), fileCount, fileMB: fileSize / (1024 * 1024) });
      } catch { /* ignore */ }
    };
    fetchStorage();

    const channel = supabase.channel(channelId.current)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => {
        fetchStorage();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  if (!storageData) return null;
  const maxMB = 1024;
  const pct = Math.min((storageData.totalMB / maxMB) * 100, 100);
  const color = pct < 50 ? "#22c55e" : pct < 80 ? "#eab308" : "#ef4444";
  const bgColor = pct < 50 ? "bg-green-500" : pct < 80 ? "bg-yellow-500" : "bg-red-500";
  const formatSize = (mb: number) => mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : mb >= 1 ? `${mb.toFixed(1)} MB` : `${(mb * 1024).toFixed(0)} KB`;

  if (inline) {
    return (
      <div className="bg-muted/30 rounded-xl p-2.5 space-y-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-foreground/80">{formatSize(storageData.totalMB)} / 1 GB</span>
            <span className="text-[9px] font-bold" style={{ color }}>{Math.round(pct)}%</span>
          </div>
          <div className="w-full h-2.5 bg-muted rounded-full overflow-hidden">
            <div className={`h-full rounded-full transition-all duration-700 ${bgColor}`} style={{ width: `${Math.max(pct, 1)}%` }} />
          </div>
        </div>
        <div className="space-y-1 text-[9px] text-muted-foreground">
          <div className="flex items-center justify-between">
            <span>Text ({storageData.textCount})</span>
            <span className="font-medium text-foreground/70">{formatSize(storageData.textMB)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Photos ({storageData.photoCount})</span>
            <span className="font-medium text-foreground/70">{formatSize(storageData.photoMB)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Videos ({storageData.videoCount})</span>
            <span className="font-medium text-foreground/70">{formatSize(storageData.videoMB)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Audio ({storageData.audioCount})</span>
            <span className="font-medium text-foreground/70">{formatSize(storageData.audioMB)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Files ({storageData.fileCount})</span>
            <span className="font-medium text-foreground/70">{formatSize(storageData.fileMB)}</span>
          </div>
        </div>
      </div>
    );
  }

  const circumference = 2 * Math.PI * 9;
  const dashOffset = circumference - (pct / 100) * circumference;

  return (
    <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
      <button onClick={() => setDialogOpen(true)} className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-muted/50 hover:bg-muted transition-colors" title="Storage Usage">
        <Database className="w-3.5 h-3.5 text-muted-foreground" />
        <svg width="24" height="24" className="cursor-pointer">
          <circle cx="12" cy="12" r="9" fill="none" stroke="hsl(var(--muted))" strokeWidth="2.5" />
          <circle cx="12" cy="12" r="9" fill="none" stroke={color} strokeWidth="2.5" strokeDasharray={circumference * 0.75} strokeDashoffset={dashOffset} strokeLinecap="round" transform="rotate(-90 12 12)" className="transition-all duration-500" />
          <text x="12" y="13" textAnchor="middle" dominantBaseline="middle" fill={color} fontSize="6" fontWeight="bold">{pct < 1 ? "<1" : Math.round(pct)}%</text>
        </svg>
      </button>
      <DialogContent className="bg-card border-border max-w-[280px] z-[9999]">
        <DialogHeader>
          <DialogTitle className="text-base flex items-center gap-2"><Database className="w-4 h-4 text-primary" /> Storage Usage</DialogTitle>
        </DialogHeader>
        <div className="space-y-2 text-sm text-muted-foreground pt-2">
          <p className="flex items-center gap-1.5">Text: {storageData.textCount} msgs ({formatSize(storageData.textMB)})</p>
          <p className="flex items-center gap-1.5">Photos: {storageData.photoCount} ({formatSize(storageData.photoMB)})</p>
          <p>Videos: {storageData.videoCount} ({formatSize(storageData.videoMB)})</p>
          <p>Audio: {storageData.audioCount} ({formatSize(storageData.audioMB)})</p>
          <hr className="border-border my-2" />
          <p className="font-medium text-foreground">Total: {formatSize(storageData.totalMB)} / 1 GB</p>
        </div>
      </DialogContent>
    </Dialog>
  );
};

// ─── Media Viewer ─────────────────────────────────────────────────────────────
type MediaViewerItem = { url: string; type: string; msg?: Message };

export const MediaViewer = ({
  url, type, onClose, onSave, onReply,
  items, initialIndex = 0,
  onSaveItem, onReplyItem,
  viewOnce = false,
}: {
  url: string;
  type: string;
  onClose: () => void;
  onSave?: () => void;
  onReply?: () => void;
  items?: MediaViewerItem[];
  initialIndex?: number;
  onSaveItem?: (url: string) => void;
  onReplyItem?: (msg: Message) => void;
  viewOnce?: boolean;
}) => {
  const [idx, setIdx] = useState(initialIndex);
  const hasGroup = items && items.length > 1;
  const curr = hasGroup ? items[idx] : { url, type };
  const canPrev = hasGroup && idx > 0;
  const canNext = hasGroup && idx < items.length - 1;

  // View-once: auto-close on blur / tab hide (screenshot deterrent)
  useEffect(() => {
    if (!viewOnce) return;
    const close = () => onClose();
    const onVis = () => { if (document.hidden) close(); };
    window.addEventListener("blur", close);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("blur", close);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [viewOnce, onClose]);

  const handleSave = viewOnce ? undefined : (hasGroup && onSaveItem ? () => onSaveItem(curr.url) : onSave);
  const handleReply = hasGroup && onReplyItem && curr.msg ? () => onReplyItem(curr.msg!) : onReply;

  const blockCtx = viewOnce ? (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); } : undefined;
  const voStyle: React.CSSProperties = viewOnce
    ? { userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none", pointerEvents: "auto" }
    : {};

  return (
    <div className="fixed inset-0 z-[99999] bg-black/90 flex items-center justify-center" onClick={onClose} onContextMenu={blockCtx} style={voStyle}>
      {/* Top bar */}
      <div className="absolute top-0 left-0 right-0 flex items-center justify-between px-4 py-3 z-10" onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} className="p-2 text-white/80 hover:text-white rounded-full hover:bg-white/10 transition-colors"><X className="w-6 h-6" /></button>
        {viewOnce && (
          <span className="text-white/70 text-xs uppercase tracking-widest font-semibold">View once</span>
        )}
        {hasGroup && !viewOnce && (
          <span className="text-white/60 text-sm">{idx + 1} / {items.length}</span>
        )}
        <div className="flex items-center gap-1">
          {handleReply && (
            <button onClick={handleReply} className="p-2.5 text-white/80 hover:text-white rounded-full hover:bg-white/15 transition-colors" title="Reply">
              <CornerUpLeft className="w-5 h-5" />
            </button>
          )}
          {handleSave && (
            <button onClick={handleSave} className="p-2.5 text-white/80 hover:text-white rounded-full hover:bg-white/15 transition-colors" title="Save">
              <Download className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Prev arrow */}
      {canPrev && !viewOnce && (
        <button
          onClick={(e) => { e.stopPropagation(); setIdx(i => i - 1); }}
          className="absolute left-3 top-1/2 -translate-y-1/2 z-10 p-2 text-white/80 hover:text-white rounded-full bg-black/40 hover:bg-black/60 transition-colors"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
      )}

      {/* Media */}
      <div onClick={(e) => e.stopPropagation()} onContextMenu={blockCtx} className="max-w-[90vw] max-h-[90vh]" style={voStyle}>
        {curr.type === "video"
          ? <video key={curr.url} src={curr.url} controls={!viewOnce} autoPlay controlsList={viewOnce ? "nodownload noremoteplayback" : undefined} disablePictureInPicture={viewOnce} onContextMenu={blockCtx} className="max-w-full max-h-[85vh] rounded-lg" style={voStyle} />
          : <img key={curr.url} src={curr.url} alt="media" draggable={!viewOnce} onContextMenu={blockCtx} className="max-w-full max-h-[85vh] object-contain rounded-lg" style={voStyle} />}
      </div>

      {/* Next arrow */}
      {canNext && !viewOnce && (
        <button
          onClick={(e) => { e.stopPropagation(); setIdx(i => i + 1); }}
          className="absolute right-3 top-1/2 -translate-y-1/2 z-10 p-2 text-white/80 hover:text-white rounded-full bg-black/40 hover:bg-black/60 transition-colors"
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      )}
    </div>
  );
};

// ─── Slash Command helpers ─────────────────────────────────────────────────────
const getCommandIcon = (command: string): LucideIcon => {
  if (command.startsWith("@ai image") || command.startsWith("@ai draw")) return ImageIcon;
  if (command.startsWith("@ai")) return Sparkles;
  if (command.startsWith("/clear")) return Trash2;
  if (command === "/media") return Film;
  if (command === "/recent" || command.startsWith("/recent ")) return Clock;
  if (command === "/rps") return Gamepad2;
  if (command === "/ttt") return Hash;
  if (command === "/chess") return Swords;
  if (command === "/leaderboard") return Trophy;
  if (command === "/kick" || command === "/ban") return UserX;
  if (command === "/unban") return UserCheck;
  if (command === "/mute") return VolumeX;
  if (command === "/unmute") return Volume2;
  return Command;
};

const GLASS_CARD_STYLE = {
  background: "rgba(14,10,30,0.92)",
  backdropFilter: "blur(20px)",
  border: "1px solid rgba(167,139,250,0.2)",
} as const;

const GLASS_HEADER_STYLE = {
  background: "linear-gradient(135deg, rgba(124,58,237,0.45), rgba(109,40,217,0.2))",
  borderBottom: "1px solid rgba(167,139,250,0.15)",
} as const;

// ─── Slash Command Menu ───────────────────────────────────────────────────────
export const SlashCommandMenu = ({ filter, onSelect, isAdmin }: { filter: string; onSelect: (cmd: string) => void; isAdmin: boolean }) => {
  const allCmds = [...(isAdmin ? [...SLASH_COMMANDS, ...ADMIN_SLASH_COMMANDS] : SLASH_COMMANDS), ...AI_COMMANDS];
  const filtered = allCmds.filter((c) => c.command.startsWith(filter));
  if (filtered.length === 0) return null;
  return (
    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-[9999] w-[90%] max-w-sm rounded-2xl overflow-hidden shadow-2xl" style={GLASS_CARD_STYLE}>
      <div className="px-3.5 py-2 flex items-center gap-2" style={GLASS_HEADER_STYLE}>
        <Command className="w-3 h-3 text-violet-400" />
        <p className="text-[10px] font-bold text-violet-300 tracking-widest uppercase">Commands</p>
      </div>
      <div className="p-1 flex flex-col">
        {filtered.map((cmd) => {
          const Icon = getCommandIcon(cmd.command);
          return (
            <button key={cmd.command} onClick={() => onSelect(cmd.command)}
              className="w-full text-left px-3 py-2 rounded-xl flex items-center gap-3 text-xs transition-colors hover:bg-violet-500/15">
              <Icon className="w-3.5 h-3.5 shrink-0 text-violet-400/60" />
              <span className="font-mono text-violet-300 font-medium">{cmd.command}</span>
              <span className="text-white/35 text-[10px] ml-auto truncate">{cmd.description}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

// Category grouping for slash commands
const GAME_CMDS = new Set(["/rps", "/ttt", "/chess", "/leaderboard"]);
const CLEANUP_CMDS = new Set([
  "/clear", "/clear ", "/clear-images", "/clear-videos",
  "/clear-media", "/clear-files", "/clear-ai", "/media", "/recent ",
]);
const AI_CMDS = new Set(["@ai ", "@ai-image "]);
type SlashCategory = "ai" | "games" | "cleanup" | "admin";
const CATEGORY_META: Record<SlashCategory, { label: string; icon: LucideIcon; tint: string }> = {
  admin:   { label: "Admin",     icon: UserX,    tint: "text-rose-300" },
  cleanup: { label: "Chat",      icon: Trash2,   tint: "text-sky-300" },
  games:   { label: "Games",     icon: Gamepad2, tint: "text-emerald-300" },
  ai:      { label: "AI",        icon: Sparkles, tint: "text-purple-300" },
};

const categorize = (cmd: string): SlashCategory => {
  if (AI_CMDS.has(cmd)) return "ai";
  if (GAME_CMDS.has(cmd)) return "games";
  if (CLEANUP_CMDS.has(cmd)) return "cleanup";
  return "admin";
};

export const SlashCommandPopup = ({ onSelect, isAdmin, onClose }: { onSelect: (cmd: string) => void; isAdmin: boolean; onClose: () => void }) => {
  const allCmds = [
    ...(isAdmin ? [...SLASH_COMMANDS, ...ADMIN_SLASH_COMMANDS] : SLASH_COMMANDS),
    ...AI_COMMANDS,
  ];
  const [visible, setVisible] = useState(false);
  const [activeCategory, setActiveCategory] = useState<SlashCategory | null>(null);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const handleClose = () => {
    setVisible(false);
    setTimeout(onClose, 150);
  };

  const grouped = useMemo(() => {
    const g: Record<SlashCategory, typeof allCmds> = { ai: [], games: [], cleanup: [], admin: [] };
    for (const c of allCmds) g[categorize(c.command)].push(c);
    return g;
  }, [allCmds]);

  const categories = (Object.keys(CATEGORY_META) as SlashCategory[]).filter((k) => grouped[k].length > 0);
  const activeCmds = activeCategory ? grouped[activeCategory] : [];

  return (
    <>
      <div className="fixed inset-0 z-[9998]" onClick={handleClose} />
      <div
        className="absolute bottom-full right-0 mb-2 origin-bottom-right z-[9999]"
        style={{
          opacity: visible ? 1 : 0,
          transform: visible ? "scale(1) translateY(0)" : "scale(0.88) translateY(8px)",
          transition: "opacity 0.15s ease, transform 0.2s cubic-bezier(0.34,1.3,0.64,1)",
          pointerEvents: visible ? "auto" : "none",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rounded-2xl overflow-hidden shadow-2xl w-64 max-h-80 flex flex-col" style={GLASS_CARD_STYLE}>
          <div className="sticky top-0 px-3 py-2.5 flex items-center gap-2 shrink-0" style={GLASS_HEADER_STYLE}>
            {activeCategory ? (
              <button
                onClick={() => setActiveCategory(null)}
                className="p-0.5 -ml-1 rounded-lg hover:bg-violet-500/15 text-violet-300"
                aria-label="Back to categories"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            ) : (
              <Command className="w-3.5 h-3.5 text-violet-400" />
            )}
            <p className="text-[11px] font-bold text-violet-300 tracking-wider uppercase">
              {activeCategory ? CATEGORY_META[activeCategory].label : "Commands"}
            </p>
          </div>

          {!activeCategory ? (
            <div className="p-2 grid grid-cols-2 gap-2">
              {categories.map((cat) => {
                const meta = CATEGORY_META[cat];
                const Icon = meta.icon;
                return (
                  <button
                    key={cat}
                    onClick={() => setActiveCategory(cat)}
                    className="flex flex-col items-center justify-center gap-1.5 py-3 rounded-xl bg-violet-500/5 hover:bg-violet-500/15 border border-violet-400/10 transition-colors"
                  >
                    <Icon className={`w-5 h-5 ${meta.tint}`} />
                    <span className="text-[11px] font-semibold text-white/80">{meta.label}</span>
                    <span className="text-[9px] text-white/40">{grouped[cat].length} cmds</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="p-1.5 overflow-y-auto flex flex-col gap-0.5">
              {activeCmds.map((cmd) => {
                const Icon = getCommandIcon(cmd.command);
                return (
                  <button
                    key={cmd.command}
                    onClick={() => { onSelect(cmd.command); handleClose(); }}
                    className="w-full text-left px-3 py-2 rounded-xl flex items-center gap-3 text-xs transition-colors hover:bg-violet-500/15"
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0 text-violet-400/60" />
                    <span className="font-mono text-violet-300 font-medium">{cmd.command}</span>
                    <span className="text-white/35 text-[10px] ml-auto truncate">{cmd.description}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
};

// ─── Voice Message Player ─────────────────────────────────────────────────────
export const VoiceMessagePlayer = ({ url, isMine }: { url: string; isMine: boolean }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => setCurrentTime(audio.currentTime);
    const onMeta = () => setDuration(audio.duration);
    const onEnd = () => setIsPlaying(false);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onMeta);
    audio.addEventListener("ended", onEnd);
    return () => {
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onMeta);
      audio.removeEventListener("ended", onEnd);
    };
  }, []);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) audioRef.current.pause(); else audioRef.current.play();
    setIsPlaying(p => !p);
  };

  const cycleSpeed = () => {
    const rates = [1, 1.5, 2];
    const next = rates[(rates.indexOf(playbackRate) + 1) % rates.length];
    setPlaybackRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const formatTime = (t: number) => {
    if (!isFinite(t) || isNaN(t)) return "0:00";
    return `${Math.floor(t / 60)}:${Math.floor(t % 60).toString().padStart(2, "0")}`;
  };

  const BAR_COUNT = 40;

  const waveformBars = useMemo(() => {
    let s = 0;
    for (let i = 0; i < url.length; i++) s = ((s * 31) + url.charCodeAt(i)) >>> 0;
    const lcg = (n: number) => (((n * 1664525) + 1013904223) >>> 0);
    return Array.from({ length: BAR_COUNT }, (_, i) => {
      s = lcg(s);
      const r = (s >>> 0) / 0xFFFFFFFF;
      const pos = i / (BAR_COUNT - 1);
      const envelope = 0.3 + 0.7 * Math.sin(pos * Math.PI);
      return Math.max(12, Math.round((20 + r * 65) * envelope + 8));
    });
  }, [url]);

  const progress = duration > 0 ? currentTime / duration : 0;
  const playheadIndex = Math.round(progress * (BAR_COUNT - 1));

  const handleWaveformClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!audioRef.current || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audioRef.current.currentTime = ratio * duration;
  };

  return (
    <div className={`flex items-center gap-2.5 px-3 py-2.5 rounded-2xl ${isMine ? "bg-white/20" : "bg-muted/50"} min-w-[220px] max-w-[252px]`}>
      <audio ref={audioRef} src={url} preload="metadata" />

      <button
        onClick={togglePlay}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all active:scale-90 shadow-sm ${isMine ? "bg-white text-primary hover:bg-white/90" : "bg-primary text-primary-foreground hover:bg-primary/90"}`}
      >
        {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>

      <div className="flex-1 flex flex-col gap-1 min-w-0">
        <div
          className="relative flex items-end gap-[1.5px] h-8 cursor-pointer select-none"
          onClick={handleWaveformClick}
        >
          {waveformBars.map((h, i) => {
            const isPlayed = i <= playheadIndex;
            const proximity = Math.abs(i - playheadIndex);
            const isNearPlayhead = isPlaying && proximity <= 4;
            return (
              <div
                key={i}
                className={[
                  "rounded-full transition-colors duration-75",
                  isPlayed ? (isMine ? "bg-white" : "bg-primary") : (isMine ? "bg-white/25" : "bg-muted-foreground/25"),
                  isNearPlayhead ? "voice-waveform-bar" : "",
                ].join(" ")}
                style={{
                  width: "2.5px",
                  height: `${h}%`,
                  transformOrigin: "bottom",
                  animationDuration: isNearPlayhead ? `${0.38 + proximity * 0.07}s` : undefined,
                }}
              />
            );
          })}

          {duration > 0 && (
            <div
              className={`absolute bottom-[28%] w-2 h-2 rounded-full pointer-events-none ${isMine ? "bg-white" : "bg-primary"}`}
              style={{
                left: `calc(${progress * 100}% - 4px)`,
                transition: "left 0.1s linear",
                boxShadow: isMine ? "0 0 7px 2px rgba(255,255,255,0.7)" : "0 0 7px 2px rgba(139,92,246,0.65)",
              }}
            />
          )}
        </div>

        <div className="flex items-center justify-between gap-1">
          <span className={`text-[10px] tabular-nums ${isMine ? "text-white/80" : "text-muted-foreground"}`}>
            {formatTime(currentTime)}
          </span>
          <button
            onClick={(e) => { e.stopPropagation(); cycleSpeed(); }}
            className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md transition-all ${isMine ? "text-white/80 bg-white/15 hover:bg-white/25" : "text-muted-foreground bg-muted hover:bg-muted-foreground/20"}`}
          >
            {playbackRate}×
          </button>
          <span className={`text-[10px] tabular-nums ${isMine ? "text-white/60" : "text-muted-foreground/70"}`}>
            {formatTime(duration)}
          </span>
        </div>
      </div>
    </div>
  );
};

// ─── File Message Bubble ──────────────────────────────────────────────────────
export const getFileIcon = (fileType: string) => {
  switch (fileType) {
    case "pdf": return <FileText className="w-8 h-8 text-red-400" />;
    case "doc": return <FileText className="w-8 h-8 text-blue-400" />;
    case "xls": return <FileSpreadsheet className="w-8 h-8 text-green-400" />;
    case "ppt": return <FileText className="w-8 h-8 text-orange-400" />;
    case "zip": return <FileArchive className="w-8 h-8 text-yellow-400" />;
    case "html": return <FileCode className="w-8 h-8 text-purple-400" />;
    case "txt": return <FileText className="w-8 h-8 text-gray-400" />;
    case "code": return <FileCode className="w-8 h-8 text-cyan-400" />;
    default: return <FileIcon className="w-8 h-8 text-muted-foreground" />;
  }
};

export const getFileTypeLabel = (fileType: string) => {
  switch (fileType) {
    case "pdf": return "PDF";
    case "doc": return "Document";
    case "xls": return "Spreadsheet";
    case "ppt": return "Presentation";
    case "zip": return "Archive";
    case "html": return "HTML";
    case "txt": return "Text";
    case "code": return "Code";
    default: return "File";
  }
};

export const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
};

interface FileMessageBubbleProps {
  url: string;
  fileType: string;
  fileName?: string;
  fileSize?: number;
  isMine: boolean;
}

export const FileMessageBubble = ({ url, fileType, fileName, fileSize, isMine }: FileMessageBubbleProps) => {
  let displayName = `file.${fileType}`;
  let displaySize: number | undefined = fileSize;
  if (fileName) {
    if (fileName.includes("|")) {
      const [name, sizeStr] = fileName.split("|");
      displayName = name || displayName;
      displaySize = parseInt(sizeStr, 10) || undefined;
    } else {
      displayName = fileName;
    }
  }

  const [dlState, setDlState] = useState<"idle" | "fetching" | "done" | "error">("idle");
  const [dlProgress, setDlProgress] = useState(0);

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (dlState === "fetching") return;
    setDlState("fetching");
    setDlProgress(0);
    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("GET", url, true);
        xhr.responseType = "blob";
        xhr.onprogress = (ev) => {
          if (ev.lengthComputable) setDlProgress(Math.round((ev.loaded / ev.total) * 100));
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.response as Blob);
          else reject(new Error(`HTTP ${xhr.status}`));
        };
        xhr.onerror = () => reject(new Error("Network error"));
        xhr.send();
      });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = displayName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
      setDlState("done");
      setTimeout(() => setDlState("idle"), 3000);
    } catch {
      setDlState("error");
      setTimeout(() => setDlState("idle"), 3000);
    }
  };

  return (
    <div
      className={`w-56 rounded-2xl px-4 py-3 cursor-pointer transition-all hover:brightness-110 ${isMine ? "rounded-br-md" : "rounded-bl-md"}`}
      style={{
        background: isMine
          ? "linear-gradient(135deg, hsl(270,85%,45%) 0%, hsl(280,90%,50%) 100%)"
          : "linear-gradient(135deg, rgba(60,10,100,0.55) 0%, rgba(90,20,160,0.4) 100%)",
        border: isMine ? "none" : "1px solid rgba(160,80,255,0.25)",
        backdropFilter: "blur(8px)",
        color: "white",
        boxShadow: isMine ? "0 2px 12px rgba(120,40,200,0.35)" : "none",
      }}
      onClick={handleDownload}
    >
      <div className="flex items-center gap-3">
        <div className="shrink-0 p-2 bg-white/10 rounded-xl">
          {dlState === "fetching"
            ? <div className="w-8 h-8 flex items-center justify-center"><svg className="animate-spin w-6 h-6 text-white/70" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeDasharray="31.4" strokeDashoffset="10" strokeLinecap="round"/></svg></div>
            : dlState === "done"
            ? <svg className="w-8 h-8 text-green-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
            : dlState === "error"
            ? <svg className="w-8 h-8 text-red-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            : getFileIcon(fileType)
          }
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate" title={displayName}>{displayName}</p>
          <p className="text-xs text-white/60 mt-0.5 flex items-center gap-1 flex-wrap">
            {dlState === "fetching"
              ? <span className="text-white/80">Downloading{dlProgress > 0 ? ` ${dlProgress}%` : "…"}</span>
              : dlState === "done"
              ? <span className="text-green-300">Downloaded ✓</span>
              : dlState === "error"
              ? <span className="text-red-300">Failed — tap to retry</span>
              : <><span>{getFileTypeLabel(fileType)}</span>{displaySize ? <span>• {formatFileSize(displaySize)}</span> : null}</>
            }
          </p>
          {dlState === "fetching" && dlProgress > 0 && (
            <div className="mt-1.5 w-full h-1 bg-white/20 rounded-full overflow-hidden">
              <div className="h-full bg-white rounded-full transition-all duration-150" style={{ width: `${dlProgress}%` }} />
            </div>
          )}
        </div>
        <div className="shrink-0 opacity-60">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="7 10 12 15 17 10"/>
            <line x1="12" y1="15" x2="12" y2="3"/>
          </svg>
        </div>
      </div>
    </div>
  );
};
