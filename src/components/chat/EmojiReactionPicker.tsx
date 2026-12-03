import { useState, useEffect, useRef, useCallback, useMemo, forwardRef, useImperativeHandle } from "react";
import Picker from "@emoji-mart/react";
import data from "@emoji-mart/data";
import { Reply, Pencil, History, Star } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { QUICK_EMOJIS } from "./constants";
import type { ReplyPreview } from "./types";

// ─── Instagram-style smile-plus icon ─────────────────────────────────────────
export const IgSmileIcon = ({ className = "w-3.5 h-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M21 11.5a8.5 8.5 0 1 1-5.4-7.9" />
    <path d="M8.5 14s1.2 1.6 3.5 1.6 3.5-1.6 3.5-1.6" />
    <circle cx="9" cy="10" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="15" cy="10" r="0.9" fill="currentColor" stroke="none" />
    <path d="M19 3v4M17 5h4" />
  </svg>
);

// ─── Instagram-style 3-dot vertical icon ─────────────────────────────────────
export const IgDotsIcon = ({ className = "w-3.5 h-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <circle cx="12" cy="5" r="1.6" />
    <circle cx="12" cy="12" r="1.6" />
    <circle cx="12" cy="19" r="1.6" />
  </svg>
);

// ─── Hook: keep floating element pinned to anchor on scroll/resize ────────────
export const useFollowAnchor = (getAnchorRect: () => DOMRect | null, onLost: () => void) => {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const r = getAnchorRect();
      if (!r) { onLost(); return; }
      if (r.bottom < -40 || r.top > window.innerHeight + 40) { onLost(); return; }
      setTick((t) => (t + 1) % 1000000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [getAnchorRect, onLost]);
  return tick;
};

// ─── Reply Preview Block ──────────────────────────────────────────────────────
interface ReplyPreviewBlockProps {
  replyPreview: ReplyPreview | null;
  msgIsMine: boolean;
  replierIsMine: boolean;
  onJump: () => void;
  thumb: React.ReactNode;
  label: React.ReactNode;
  containerStyle?: "bubble" | "card";
}

export const ReplyPreviewBlock = ({ replyPreview, onJump, thumb, label, containerStyle = "card", msgIsMine }: ReplyPreviewBlockProps) => {
  if (!replyPreview) return null;
  return (
    <div
      className={`cursor-pointer select-none mb-1 flex items-stretch gap-1 ${msgIsMine ? "flex-row-reverse justify-start" : "flex-row justify-start"}`}
      onClick={(e) => { e.stopPropagation(); onJump(); }}
    >
      {/* Thin vertical bar */}
      <div
        className="shrink-0 self-stretch"
        style={{
          width: 3,
          borderRadius: 99,
          background: msgIsMine ? "hsl(270,85%,65%)" : "rgba(255,255,255,0.25)",
          minHeight: 28,
        }}
      />
      {/* Preview bubble — fits content, doesn't stretch */}
      <div
        className="px-3 py-1.5 max-w-[200px] min-w-0"
        style={{
          background: msgIsMine ? "hsla(270,85%,55%,0.15)" : "rgba(255,255,255,0.08)",
          borderRadius: msgIsMine
            ? "12px 0px 0px 12px"
            : "0px 12px 12px 0px",
        }}
      >
        {thumb && (
          <div className="flex items-center gap-1.5 mt-0.5">
            {thumb}
            {label && (
              <p className={`text-[11px] truncate leading-tight ${msgIsMine ? "text-white/55" : "text-white/50"}`}>
                {label}
              </p>
            )}
          </div>
        )}
        {!thumb && label && (
          <p className={`text-[11px] truncate leading-tight ${msgIsMine ? "text-white/55" : "text-white/50"}`}>
            {label}
          </p>
        )}
      </div>
    </div>
  );
};

// ─── Reaction Badge ───────────────────────────────────────────────────────────
export const ReactionBadge = ({
  emoji, count, isMyReaction, onClick,
}: {
  emoji: string; count: number; isMyReaction: boolean; reactorNames?: string[]; onClick: () => void;
}) => {
  const [animate, setAnimate] = useState(false);

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setAnimate(true);
    setTimeout(() => setAnimate(false), 400);
    onClick();
  };

  return (
    <div className="relative inline-block">
      <button
        className={`flex items-center gap-0.5 text-sm rounded-full px-2 py-0.5 cursor-pointer select-none border transition-all duration-200
          ${isMyReaction ? "bg-primary/20 border-primary/50 hover:bg-primary/30" : "bg-card border-border hover:bg-muted"}
          ${animate ? "scale-125" : "scale-100"}`}
        style={{ transition: animate ? "transform 0.15s cubic-bezier(0.34,1.56,0.64,1)" : "transform 0.2s ease, background 0.2s ease" }}
        onClick={handleClick}
      >
        <span className={animate ? "animate-bounce-once" : ""}>{emoji}</span>
        {count > 1 && <span className="text-[10px] font-medium text-muted-foreground ml-0.5">{count}</span>}
      </button>
    </div>
  );
};

// ─── Message Action Menu (more options dropdown) ──────────────────────────────
interface MessageActionMenuProps {
  getAnchorRect: () => DOMRect | null;
  isMine: boolean;
  onClose: () => void;
  onCopy?: () => void;
  onEdit?: () => void;
  onEditHistory?: () => void;
  createdAt?: string;
}

export const MessageActionMenu = ({ getAnchorRect, isMine, onClose, onCopy, onEdit, onEditHistory, createdAt }: MessageActionMenuProps) => {
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; openAbove?: boolean }>({ top: 0, left: 0 });

  useEffect(() => {
    const r = getAnchorRect();
    if (!r) { onClose(); return; }

    const menuW = 160;
    const items = [onCopy, onEdit, onEditHistory].filter(Boolean).length;
    const menuH = 44 * items + (createdAt ? 56 : 0) + 8;
    const viewH = window.innerHeight;
    const viewW = window.innerWidth;

    // Smart vertical: open above button if in lower 55% of screen, else below
    const openAbove = r.bottom > viewH * 0.55;
    let top = openAbove ? r.top - menuH - 6 : r.bottom + 6;
    top = Math.max(8, Math.min(top, viewH - menuH - 8));

    // Smart horizontal: center menu on button, clamp to screen edges
    let left = r.left + (r.width / 2) - (menuW / 2);
    left = Math.max(8, Math.min(left, viewW - menuW - 8));

    setPos({ top, left, openAbove });
    requestAnimationFrame(() => setVisible(true));

    const close = () => onClose();
    window.addEventListener("scroll", close, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", close, { capture: true });
  }, []);

  const Item = ({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) => (
    <button
      onClick={(e) => { e.stopPropagation(); onClick(); onClose(); }}
      onTouchEnd={(e) => { e.stopPropagation(); e.preventDefault(); onClick(); onClose(); }}
      className={`w-full flex items-center justify-between px-4 py-3 text-sm transition-colors text-left ${danger ? "text-destructive hover:bg-destructive/10" : "text-foreground hover:bg-muted/70 active:bg-muted"}`}
    >
      <span className="flex-1">{label}</span>
      <span className={`shrink-0 ${danger ? "text-destructive" : "text-muted-foreground"}`}>{icon}</span>
    </button>
  );

  return (
    <>
      <div
        className="fixed inset-0 z-[9998]"
        onClick={(e) => { e.stopPropagation(); onClose(); }}
        onTouchEnd={(e) => { e.stopPropagation(); onClose(); }}
      />
      <div
        className="fixed z-[9999] bg-card border border-border rounded-2xl shadow-2xl overflow-hidden"
        style={{
          top: pos.top,
          left: pos.left,
          width: "max-content",
          minWidth: 110,
          opacity: visible ? 1 : 0,
          transform: visible ? "scale(1) translateY(0)" : "scale(0.94) translateY(8px)",
          transformOrigin: pos.openAbove
            ? (isMine ? "bottom right" : "bottom left")
            : (isMine ? "top right" : "top left"),
          transition: "opacity 0.15s ease, transform 0.18s cubic-bezier(0.34,1.3,0.64,1)",
        }}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        {createdAt && (
          <div className="px-4 py-2.5 border-b border-border/50 text-center">
            <p className="text-[11px] text-muted-foreground font-medium whitespace-nowrap">
              {new Date(createdAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}
            </p>
            <p className="text-[11px] text-muted-foreground font-medium">
              {new Date(createdAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
            </p>
          </div>
        )}
        {onCopy && <Item icon={<svg viewBox="0 0 24 24" className="w-4 h-4 fill-current"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>} label="Copy" onClick={onCopy} />}
        {onEdit && <Item icon={<Pencil className="w-4 h-4" />} label="Edit" onClick={onEdit} />}
        {onEditHistory && <Item icon={<History className="w-4 h-4" />} label="Edit history" onClick={onEditHistory} />}
      </div>
    </>
  );
};

// ─── Emoji + GIF + Sticker Picker (input bar) ────────────────────────────────
const GIPHY_API_KEY = import.meta.env.VITE_GIPHY_API_KEY as string;
type GiphyItem = { id: string; url: string; preview: string; title: string };
const GIPHY_LIMIT = 50;

export type StarredMediaItem = { id: string; url: string; preview: string; title: string };

interface EmojiGifPickerProps {
  onEmojiSelect: (emoji: string) => void;
  onGifSelect: (url: string, previewUrl: string) => void;
  onClose: () => void;
  anchorRef?: React.RefObject<HTMLButtonElement>;
  starredUrls: Set<string>;
  starredItems: StarredMediaItem[];
  onToggleStar: (url: string, previewUrl: string, title: string, type: "gif" | "sticker") => Promise<void>;
}

export interface EmojiGifPickerHandle {
  requestClose: () => void;
}

export const EmojiGifPicker = forwardRef<EmojiGifPickerHandle, EmojiGifPickerProps>(({ onEmojiSelect, onGifSelect, onClose, anchorRef, starredUrls, starredItems, onToggleStar }, forwardedRef) => {
  const [tab, setTab] = useState<"emoji" | "gif" | "sticker" | "starred">("emoji");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<GiphyItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const gridScrollRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ bottom: 72, left: 0 });
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const BOX_W = Math.min(340, window.innerWidth * 0.90);
    const isMobile = window.innerWidth < 640;
    if (isMobile) {
      setPos({ bottom: 72, left: Math.round((window.innerWidth - BOX_W) / 2) });
    } else {
      if (anchorRef?.current) {
        const rect = anchorRef.current.getBoundingClientRect();
        let left = rect.right - BOX_W;
        if (left < 8) left = 8;
        if (left + BOX_W > window.innerWidth - 8) left = window.innerWidth - BOX_W - 8;
        setPos({ bottom: window.innerHeight - rect.top + 8, left });
      } else {
        setPos({ bottom: 72, left: window.innerWidth - BOX_W - 16 });
      }
    }
    const t = setTimeout(() => setVisible(true), 10);
    return () => clearTimeout(t);
  }, [anchorRef]);

  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleClose = useCallback(() => {
    setVisible(false);
    if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    closeTimeoutRef.current = setTimeout(onClose, 180);
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    };
  }, []);

  useImperativeHandle(forwardedRef, () => ({ requestClose: handleClose }), [handleClose]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) handleClose();
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [handleClose]);

  const fetchGiphy = useCallback(async (query: string, type: "gif" | "sticker", off: number, append: boolean) => {
    if (append) setLoadingMore(true); else setLoading(true);
    try {
      const base = "https://api.giphy.com/v1";
      const endpoint = query.trim()
        ? `${base}/${type}s/search?api_key=${GIPHY_API_KEY}&q=${encodeURIComponent(query)}&limit=${GIPHY_LIMIT}&offset=${off}&rating=pg-13`
        : `${base}/${type}s/trending?api_key=${GIPHY_API_KEY}&limit=${GIPHY_LIMIT}&offset=${off}&rating=pg-13`;
      const res = await fetch(endpoint);
      const json = await res.json();
      const results: GiphyItem[] = (json.data || []).map((item: Record<string, unknown>) => {
        const images = (item.images as Record<string, Record<string, string>>) || {};
        const orig = images.fixed_height || {};
        const preview = images.fixed_height_small || images.preview_gif || orig;
        return { id: item.id as string, url: orig.url || "", preview: preview.url || orig.url || "", title: (item.title as string) || "" };
      }).filter((g: GiphyItem) => g.url);
      const totalCount = (json.pagination?.total_count as number) ?? 0;
      const newOffset = off + results.length;
      setItems(prev => append ? [...prev, ...results] : results);
      setOffset(newOffset);
      setHasMore(newOffset < totalCount && results.length === GIPHY_LIMIT);
    } catch {
      if (!append) setItems([]);
    } finally {
      if (append) setLoadingMore(false); else setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "gif" || tab === "sticker") {
      setSearch(""); setItems([]); setOffset(0); setHasMore(false);
      fetchGiphy("", tab, 0, false);
    }
  }, [tab]);

  const handleSearchChange = (val: string) => {
    setSearch(val); setItems([]); setOffset(0); setHasMore(false);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => fetchGiphy(val, tab as "gif" | "sticker", 0, false), 400);
  };

  useEffect(() => {
    const el = gridScrollRef.current;
    if (!el || tab === "emoji" || tab === "starred") return;
    const onScroll = () => {
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 120 && hasMore && !loadingMore && !loading) {
        fetchGiphy(search, tab as "gif" | "sticker", offset, true);
      }
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [hasMore, loadingMore, loading, search, tab, offset, fetchGiphy]);

  const TABS = [
    { id: "emoji" as const, label: "Emoji" },
    { id: "gif" as const, label: "GIF" },
    { id: "sticker" as const, label: "Sticker" },
    { id: "starred" as const, label: "⭐" },
  ];

  const renderGrid = (gridItems: GiphyItem[], gridTab: "gif" | "sticker") => (
    <div style={{ display: "grid", gridTemplateColumns: gridTab === "sticker" ? "repeat(3, 1fr)" : "repeat(2, 1fr)", gap: 4, paddingTop: 4 }}>
      {gridItems.map((item) => {
        const isStarred = starredUrls.has(item.url);
        return (
          <div
            key={item.id}
            onClick={() => { onGifSelect(item.url, item.preview); handleClose(); }}
            className="relative cursor-pointer rounded-xl overflow-hidden transition-all hover:scale-[1.03] hover:brightness-110 active:scale-95 group"
            style={{ background: "hsl(260,10%,11%)", ...(gridTab === "sticker" ? { padding: 4 } : {}) }}
          >
            <img
              src={item.preview} alt={item.title} loading="lazy"
              style={{ width: "100%", display: "block", borderRadius: 8, minHeight: gridTab === "sticker" ? 64 : 72, objectFit: gridTab === "sticker" ? "contain" : "cover" }}
            />
            <button
              onClick={(e) => { e.stopPropagation(); e.preventDefault(); void onToggleStar(item.url, item.preview, item.title, gridTab); }}
              className="absolute top-1 right-1 rounded-full p-0.5 transition-opacity"
              style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(4px)" }}
            >
              <Star
                className="w-3.5 h-3.5"
                style={{ color: isStarred ? "hsl(45,100%,60%)" : "hsl(265,8%,70%)", fill: isStarred ? "hsl(45,100%,60%)" : "none" }}
              />
            </button>
          </div>
        );
      })}
    </div>
  );

  return (
    <div
      ref={ref}
      className="rounded-2xl shadow-2xl overflow-hidden"
      style={{
        position: "fixed", bottom: pos.bottom, left: pos.left,
        width: Math.min(340, Math.round(window.innerWidth * 0.90)),
        zIndex: 9999,
        background: "hsl(260,10%,7%)",
        border: "1px solid hsl(260,10%,16%)",
        boxShadow: "0 12px 48px rgba(0,0,0,0.7), 0 0 0 1px rgba(140,60,255,0.12)",
        transformOrigin: "bottom right",
        transition: "opacity 0.18s ease, transform 0.18s cubic-bezier(0.34,1.56,0.64,1)",
        opacity: visible ? 1 : 0,
        transform: visible ? "scale(1) translateY(0)" : "scale(0.88) translateY(10px)",
        pointerEvents: visible ? "auto" : "none",
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Tab bar */}
      <div className="flex" style={{ borderBottom: "1px solid hsl(260,10%,14%)" }}>
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className="flex-1 py-2.5 text-xs font-bold transition-all flex items-center justify-center gap-1"
            style={{ color: tab === t.id ? "hsl(270,85%,72%)" : "hsl(265,8%,42%)", borderBottom: tab === t.id ? "2px solid hsl(270,85%,60%)" : "2px solid transparent", background: "transparent", letterSpacing: t.id === "gif" ? "0.08em" : undefined }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Emoji tab */}
      {tab === "emoji" && (
        <div style={{ overflow: "hidden", maxHeight: 270 }}>
          <Picker data={data} onEmojiSelect={(e: { native: string }) => onEmojiSelect(e.native)} theme="dark" set="native" previewPosition="none" skinTonePosition="none" navPosition="bottom" perLine={9} emojiSize={23} emojiButtonSize={34} maxFrequentRows={1} />
        </div>
      )}

      {/* GIF / Sticker tabs */}
      {(tab === "gif" || tab === "sticker") && (
        <div style={{ display: "flex", flexDirection: "column", height: "clamp(220px, 40vh, 300px)" }}>
          <div style={{ padding: "8px 8px 4px" }}>
            <input type="text" value={search} onChange={(e) => handleSearchChange(e.target.value)}
              placeholder={tab === "gif" ? "Search GIFs…" : "Search Stickers…"} autoFocus
              className="w-full px-3 py-2 rounded-xl text-xs outline-none"
              style={{ background: "hsl(260,10%,12%)", border: "1px solid hsl(260,10%,19%)", color: "hsl(270,15%,88%)" }}
            />
          </div>
          <div ref={gridScrollRef} className="overflow-y-auto flex-1 px-2 pb-2" style={{ scrollbarWidth: "thin" }}>
            {loading ? (
              <div className="flex items-center justify-center h-28">
                <div className="flex gap-1.5">
                  {[0,1,2].map(i => <div key={i} className="w-2 h-2 rounded-full" style={{ background: "hsl(270,85%,62%)", animation: "pulse 1.2s ease-in-out infinite", animationDelay: `${i * 0.2}s` }} />)}
                </div>
              </div>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-28 gap-2">
                <span style={{ fontSize: 28 }}>{tab === "gif" ? "🎞️" : "✨"}</span>
                <p className="text-xs" style={{ color: "hsl(265,8%,38%)" }}>{search ? "Nothing found" : "Loading…"}</p>
              </div>
            ) : (
              renderGrid(items, tab)
            )}
            {loadingMore && (
              <div className="flex justify-center py-3 gap-1.5">
                {[0,1,2].map(i => <div key={i} className="w-1.5 h-1.5 rounded-full" style={{ background: "hsl(270,85%,62%)", animation: "pulse 1.2s ease-in-out infinite", animationDelay: `${i * 0.2}s` }} />)}
              </div>
            )}
          </div>
          <div className="flex items-center justify-end px-3 py-1.5" style={{ borderTop: "1px solid hsl(260,10%,12%)" }}>
            <span style={{ fontSize: 9, color: "hsl(265,8%,30%)", letterSpacing: "0.05em" }}>Powered by GIPHY</span>
          </div>
        </div>
      )}

      {/* Starred tab */}
      {tab === "starred" && (
        <div style={{ display: "flex", flexDirection: "column", height: "clamp(220px, 40vh, 300px)" }}>
          <div ref={gridScrollRef} className="overflow-y-auto flex-1 px-2 py-2" style={{ scrollbarWidth: "thin" }}>
            {starredItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-28 gap-2">
                <Star className="w-7 h-7" style={{ color: "hsl(265,8%,30%)" }} />
                <p className="text-xs text-center" style={{ color: "hsl(265,8%,38%)" }}>No starred GIFs or stickers yet.<br />Hover any GIF/Sticker and tap ⭐ to save it.</p>
              </div>
            ) : (
              renderGrid(starredItems, "gif")
            )}
          </div>
          <div className="flex items-center justify-end px-3 py-1.5" style={{ borderTop: "1px solid hsl(260,10%,12%)" }}>
            <span style={{ fontSize: 9, color: "hsl(265,8%,30%)", letterSpacing: "0.05em" }}>Starred • {starredItems.length} saved</span>
          </div>
        </div>
      )}
    </div>
  );
});
EmojiGifPicker.displayName = "EmojiGifPicker";

// ─── Emoji Reaction Picker (per-message, above message) ───────────────────────
interface EmojiPickerProps {
  msgId: string;
  isMine: boolean;
  anchorRect?: DOMRect;
  getAnchorRect: () => DOMRect | null;
  onReact: (msgId: string, emoji: string) => void;
  onClose: () => void;
  messageContent?: string | null;
}

export const EmojiReactionPicker = ({ msgId, isMine, anchorRect, getAnchorRect, onReact, onClose }: EmojiPickerProps) => {
  const [showFull, setShowFull] = useState(false);
  const [pillVisible, setPillVisible] = useState(false);
  const [fullVisible, setFullVisible] = useState(false);
  const plusRectRef = useRef<DOMRect | null>(null);

  useFollowAnchor(getAnchorRect, onClose);

  // Pill entrance
  useEffect(() => {
    const r1 = requestAnimationFrame(() => {
      const r2 = requestAnimationFrame(() => setPillVisible(true));
      return () => cancelAnimationFrame(r2);
    });
    return () => cancelAnimationFrame(r1);
  }, []);

  // Full picker entrance whenever showFull toggles on
  useEffect(() => {
    if (!showFull) { setFullVisible(false); return; }
    const r1 = requestAnimationFrame(() => {
      const r2 = requestAnimationFrame(() => setFullVisible(true));
      return () => cancelAnimationFrame(r2);
    });
    return () => cancelAnimationFrame(r1);
  }, [showFull]);

  // ── Pill position — centered on the react button, smart above/below ──────────
  // (mirrors MessageActionMenu logic exactly, but for the pill)
  const pillPos = (() => {
    const btn = anchorRect ?? getAnchorRect();
    if (!btn) return { top: -9999, left: -9999, openAbove: true };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const PILL_W = 284; // approx: 6px+34(+)+7(divider)+6*(34 emoji)+8px
    const PILL_H = 52;
    const openAbove = btn.bottom > vh * 0.55;
    let top = openAbove ? btn.top - PILL_H - 6 : btn.bottom + 6;
    top = Math.max(8, Math.min(top, vh - PILL_H - 8));
    // right-edge align for own msgs, left-edge align for theirs (same as 3-dot)
    let left = isMine ? btn.right - PILL_W : btn.left;
    left = Math.max(8, Math.min(left, vw - PILL_W - 8));
    return { top, left, openAbove };
  })();

  // ── Full picker position — centered on screen ────────────────────────────────
  const fullPos = (() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pickerW = Math.min(352, vw - 16);
    const pickerH = Math.min(420, vh - 32);
    const top = Math.max(8, (vh - pickerH) / 2);
    const left = Math.max(8, (vw - pickerW) / 2);
    return { top, left, width: pickerW, maxH: pickerH, openAbove: false };
  })();

  const stop = (e: React.SyntheticEvent) => { e.stopPropagation(); e.preventDefault(); };
  const reactTo = (emoji: string, e: React.SyntheticEvent) => { stop(e); onReact(msgId, emoji); onClose(); };
  const goFull = (e: React.SyntheticEvent) => {
    stop(e);
    plusRectRef.current = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setShowFull(v => !v);
  };

  // Transform origins mirror 3-dot menu
  const pillTfOrigin = pillPos.openAbove
    ? (isMine ? "bottom right" : "bottom left")
    : (isMine ? "top right" : "top left");
  const fullTfOrigin = fullPos.openAbove
    ? (isMine ? "bottom right" : "bottom left")
    : (isMine ? "top right" : "top left");

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-[49997]"
        onClick={(e) => { e.stopPropagation(); onClose(); }}
        onTouchStart={(e) => { e.stopPropagation(); e.preventDefault(); }}
        onTouchEnd={(e) => { e.stopPropagation(); e.preventDefault(); onClose(); }}
      />

      {/* ── Pill ── */}
      {!showFull && (
        <div
          className="fixed z-[49998] touch-none"
          style={{
            top: pillPos.top,
            left: pillPos.left,
            transformOrigin: pillTfOrigin,
            opacity: pillVisible ? 1 : 0,
            transform: pillVisible ? "scale(1) translateY(0)" : "scale(0.88) translateY(8px)",
            transition: "opacity 0.15s ease, transform 0.18s cubic-bezier(0.34,1.3,0.64,1)",
            pointerEvents: pillVisible ? "auto" : "none",
          }}
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
        >
          <div
            className="flex items-center shadow-2xl"
            style={{
              background: "hsl(var(--card))",
              border: "1px solid hsl(var(--border))",
              borderRadius: 999,
              padding: "4px 8px 4px 6px",
              gap: 2,
              width: "max-content",
            }}
          >
            <button
              className="flex items-center justify-center shrink-0 select-none rounded-full transition-all active:scale-90 hover:bg-white/10"
              style={{ width: 34, height: 34, fontSize: 18, color: "hsl(var(--muted-foreground))" }}
              onClick={goFull}
              onTouchEnd={goFull}
            >+</button>
            <div style={{ width: 1, height: 20, background: "hsl(var(--border))", flexShrink: 0, margin: "0 3px" }} />
            {QUICK_EMOJIS.map((emoji, i) => (
              <button
                key={i}
                className="flex items-center justify-center shrink-0 select-none leading-none rounded-full transition-transform hover:scale-[1.28] active:scale-95"
                style={{ width: 34, height: 34, fontSize: 22 }}
                onClick={(e) => reactTo(emoji, e)}
                onTouchEnd={(e) => reactTo(emoji, e)}
              >{emoji}</button>
            ))}
          </div>
        </div>
      )}

      {/* ── Full picker ── */}
      {showFull && (
        <div
          className="fixed z-[49998] touch-none"
          style={{
            top: fullPos.top,
            left: fullPos.left,
            width: fullPos.width,
            transformOrigin: "center center",
            opacity: fullVisible ? 1 : 0,
            transform: fullVisible ? "scale(1) translateY(0)" : "scale(0.88) translateY(8px)",
            transition: "opacity 0.13s ease, transform 0.2s cubic-bezier(0.34,1.3,0.64,1)",
            pointerEvents: fullVisible ? "auto" : "none",
          }}
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
        >
          <div
            className="rounded-2xl shadow-2xl overflow-hidden"
            style={{
              background: "hsl(var(--card))",
              border: "1px solid hsl(var(--border))",
              maxHeight: fullPos.maxH,
            }}
          >
            <Picker
              data={data}
              onEmojiSelect={(e: { native: string }) => { onReact(msgId, e.native); onClose(); }}
              theme="dark"
              previewPosition="none"
              skinTonePosition="none"
              navPosition="none"
              maxFrequentRows={1}
              perLine={10}
              emojiSize={22}
              emojiButtonSize={32}
              set="native"
            />
          </div>
        </div>
      )}
    </>
  );
};
