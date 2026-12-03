import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { format } from "date-fns";

// Upgrade Pinterest CDN thumbnail to a higher resolution.
// URL format: https://i.pinimg.com/{size}/{hash}.jpg — swap size segment to 736x.
function hiresThumbnail(url: string): string {
  return url.replace(/\/\d+x(?:\/|$)/, "/originals/").replace(/\/originals\/originals\//, "/originals/");
}

// ─── Data fetching ─────────────────────────────────────────────────────────────
type PinData = { title: string | null; thumbnail_url: string; pinUrl: string; pinId: string; author_name: string | null };

const pinCache = new Map<string, PinData | "failed">();
const pinInflight = new Map<string, Promise<PinData | "failed">>();

function extractPinId(pinUrl: string): string {
  return pinUrl.match(/\/pin\/(\d+)/)?.[1] ?? "";
}

async function fetchPinterestPreview(url: string): Promise<PinData | "failed"> {
  try {
    const res = await fetch(`/api/pinterest-preview?url=${encodeURIComponent(url)}`, {
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return "failed";
    const json = await res.json();
    if (json.error || !json.thumbnail_url) return "failed";
    return {
      title: json.title ?? null,
      thumbnail_url: json.thumbnail_url,
      pinUrl: json.pinUrl,
      pinId: extractPinId(json.pinUrl),
      author_name: json.author_name ?? null,
    };
  } catch {
    return "failed";
  }
}

export function usePinterestData(url: string) {
  const cached = pinCache.get(url);
  const [data, setData] = useState<PinData | "failed" | null>(cached ?? null);
  useEffect(() => {
    if (pinCache.has(url)) return;
    let p = pinInflight.get(url);
    if (!p) { p = fetchPinterestPreview(url); pinInflight.set(url, p); }
    p.then(result => { pinCache.set(url, result); pinInflight.delete(url); setData(result); });
  }, [url]);
  return data && data !== "failed" ? data : null;
}

export const isPinterestUrl = (url: string): boolean => {
  try {
    const { hostname } = new URL(url);
    return hostname === "pin.it" || hostname === "pinterest.com" || hostname.endsWith(".pinterest.com");
  } catch { return false; }
};

// ─── Pinterest SVG logo path ────────────────────────────────────────────────
const PIN_LOGO_PATH =
  "M12.017 0C5.396 0 .029 5.367.029 11.987c0 5.079 3.158 9.417 7.618 11.162-.105-.949-.2-2.405.042-3.441.218-.937 1.407-5.965 1.407-5.965s-.359-.719-.359-1.782c0-1.668.967-2.914 2.171-2.914 1.023 0 1.518.769 1.518 1.69 0 1.029-.655 2.568-.994 3.995-.283 1.194.599 2.169 1.777 2.169 2.133 0 3.772-2.249 3.772-5.495 0-2.873-2.064-4.882-5.012-4.882-3.414 0-5.418 2.561-5.418 5.207 0 1.031.397 2.138.893 2.738a.36.36 0 0 1 .083.345l-.333 1.36c-.053.22-.174.267-.402.161-1.499-.698-2.436-2.889-2.436-4.649 0-3.785 2.75-7.262 7.929-7.262 4.163 0 7.398 2.967 7.398 6.931 0 4.136-2.607 7.464-6.227 7.464-1.216 0-2.359-.632-2.75-1.378l-.748 2.853c-.271 1.043-1.002 2.35-1.492 3.146C9.57 23.812 10.763 24 12.017 24c6.624 0 11.99-5.367 11.99-11.987C24.007 5.367 18.641.001 12.017.001z";

// ─── Popup player ─────────────────────────────────────────────────────────────
const PinterestPlayer = ({ pinId, title, thumbnailUrl, pinUrl, authorName, onClose }: { pinId: string; title: string | null; thumbnailUrl: string; pinUrl: string; authorName: string | null; onClose: () => void }) => {
  const isMobile = window.innerWidth < 640;
  const initW = isMobile ? Math.min(window.innerWidth - 16, 340) : 360;
  const initH = Math.round(initW * 1.5);
  const initX = isMobile ? Math.max(4, (window.innerWidth - initW) / 2) : Math.max(0, (window.innerWidth - initW) / 2);
  const initY = Math.max(8, (window.innerHeight - initH) / 2 - (isMobile ? 0 : 20));

  const [pos, setPos] = useState({ x: initX, y: initY });
  const [size, setSize] = useState({ w: initW, h: initH });
  const dragging = useRef(false);
  const resizing = useRef(false);
  const dragOffset = useRef({ x: 0, y: 0 });
  const resizeStart = useRef({ x: 0, y: 0, w: 0, h: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  const onDragStart = (e: React.MouseEvent | React.TouchEvent) => {
    if ((e.target as HTMLElement).closest(".pin-resize-handle")) return;
    dragging.current = true;
    const c = "touches" in e ? e.touches[0] : e;
    dragOffset.current = { x: c.clientX - pos.x, y: c.clientY - pos.y };
    e.preventDefault();
  };

  useEffect(() => {
    const onMove = (e: MouseEvent | TouchEvent) => {
      const c = "touches" in e ? (e as TouchEvent).touches[0] : (e as MouseEvent);
      if (dragging.current) {
        setPos({
          x: Math.max(0, Math.min(window.innerWidth - size.w, c.clientX - dragOffset.current.x)),
          y: Math.max(0, Math.min(window.innerHeight - size.h, c.clientY - dragOffset.current.y)),
        });
      }
      if (resizing.current) {
        const dw = c.clientX - resizeStart.current.x;
        const nw = Math.max(240, Math.min(window.innerWidth - pos.x - 8, resizeStart.current.w + dw));
        setSize({ w: nw, h: Math.round(nw * 1.4) });
      }
    };
    const onUp = () => { dragging.current = false; resizing.current = false; };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("mouseup", onUp);
    window.addEventListener("touchend", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("touchend", onUp);
    };
  }, [pos.x, size.w]);

  const onResizeStart = (e: React.MouseEvent | React.TouchEvent) => {
    resizing.current = true;
    const c = "touches" in e ? e.touches[0] : e;
    resizeStart.current = { x: c.clientX, y: c.clientY, w: size.w, h: size.h };
    e.stopPropagation();
    e.preventDefault();
  };

  const HEADER_H = 32;

  return createPortal(
    <div
      ref={containerRef}
      className="select-none rounded-xl overflow-hidden shadow-2xl"
      style={{ position: "fixed", left: pos.x, top: pos.y, width: size.w, zIndex: 2147483647, border: "1.5px solid hsl(var(--primary) / 0.35)" }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-2.5 cursor-grab active:cursor-grabbing"
        style={{ height: HEADER_H, background: "hsl(var(--background))", borderBottom: "1px solid hsl(var(--primary) / 0.2)", touchAction: "none" }}
        onMouseDown={onDragStart}
        onTouchStart={onDragStart}
      >
        <div className="flex items-center gap-1.5">
          <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" fill="#E60023"><path d={PIN_LOGO_PATH}/></svg>
          <span className="text-[11px] font-semibold tracking-wide" style={{ color: "#E60023" }}>Pinterest</span>
          {title && <span className="text-[10px] text-muted-foreground truncate max-w-[160px]">· {title}</span>}
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground text-[9px] hidden sm:block">drag · resize ↘</span>
          <button onClick={onClose} className="w-5 h-5 rounded-full flex items-center justify-center transition-colors hover:bg-white/10" style={{ color: "hsl(var(--muted-foreground))" }}>
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Pin content */}
      <div className="relative flex flex-col" style={{ height: size.h, background: "#0a0a0a", overflow: "hidden" }}>
        {/* Image — fills most of the popup */}
        <div className="flex-1 overflow-hidden" style={{ minHeight: 0 }}>
          <img
            src={hiresThumbnail(thumbnailUrl)}
            alt={title ?? "Pinterest pin"}
            style={{ width: "100%", height: "100%", objectFit: "contain", display: "block", background: "#111" }}
          />
        </div>

        {/* Footer — title, author, open button */}
        <div className="shrink-0 px-3 py-2.5 flex items-center gap-2" style={{ background: "#111", borderTop: "1px solid rgba(255,255,255,0.08)" }}>
          <div className="flex-1 min-w-0">
            {title && <p className="text-xs font-semibold text-white truncate">{title}</p>}
            {authorName && <p className="text-[10px] text-white/40 truncate">{authorName}</p>}
          </div>
          <a
            href={pinUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white"
            style={{ background: "#E60023" }}
          >
            <svg viewBox="0 0 24 24" className="w-3 h-3 fill-white shrink-0"><path d={PIN_LOGO_PATH}/></svg>
            Open
          </a>
        </div>

        {/* Resize handle */}
        <div
          className="pin-resize-handle absolute bottom-0 right-0 w-8 h-8 cursor-se-resize flex items-end justify-end pb-1.5 pr-1.5 z-10"
          style={{ touchAction: "none" }}
          onMouseDown={onResizeStart}
          onTouchStart={onResizeStart}
        >
          <svg viewBox="0 0 10 10" className="w-3 h-3 opacity-40">
            <path d="M9 1L1 9M9 5L5 9" stroke="white" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
        </div>
      </div>
    </div>,
    document.body
  );
};

// ─── In-chat thumbnail card ────────────────────────────────────────────────────
export const PinterestEmbed = ({ url, isMine = false, createdAt }: { url: string; isMine?: boolean; createdAt?: string }) => {
  const cached = pinCache.get(url);
  const [data, setData] = useState<PinData | "failed" | null>(cached ?? null);
  const [open, setOpen] = useState(false);
  const [thumbAspect, setThumbAspect] = useState<number | null>(null);

  useEffect(() => {
    if (pinCache.has(url)) return;
    let p = pinInflight.get(url);
    if (!p) { p = fetchPinterestPreview(url); pinInflight.set(url, p); }
    p.then(result => { pinCache.set(url, result); pinInflight.delete(url); setData(result); });
  }, [url]);

  const pinData = data && data !== "failed" ? data : null;
  const loading = data === null;
  const failed = data === "failed";

  // Portrait card — aspect defaults to 2:3, adjusts once image loads
  const aspect = thumbAspect ?? (2 / 3); // w / h
  const cardH = 180;
  const cardW = Math.max(80, Math.round(cardH * aspect));

  if (failed) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="text-white underline decoration-white/40 hover:decoration-white transition-colors break-all">{url}</a>
    );
  }

  return (
    <>
      <div className="mt-1 mb-0 relative" style={{ display: "inline-block", width: cardW, transition: "width 0.15s" }}>
        <div
          className="relative overflow-hidden rounded-xl cursor-pointer group/pin"
          style={{ width: cardW, height: cardH, border: "none", background: pinData?.thumbnail_url ? "#000" : "#E60023", transition: "width 0.15s" }}
          onClick={(e) => { e.stopPropagation(); if (pinData) setOpen(true); }}
        >
          {pinData?.thumbnail_url && !loading && (
            <img
              src={pinData.thumbnail_url}
              alt="Pinterest"
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              onLoad={(e) => {
                const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                if (w && h) setThumbAspect(w / h);
              }}
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
            />
          )}

          <div className="absolute inset-0 bg-black/20 group-hover/pin:bg-black/10 transition-colors pointer-events-none" />

          {loading && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-6 h-6 rounded-full border-2 border-white/30 border-t-white animate-spin" />
            </div>
          )}

          {/* Pinterest logo badge — bottom left */}
          <div className="absolute bottom-1.5 left-1.5 flex items-center p-1 rounded-md pointer-events-none" style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(4px)" }}>
            <svg viewBox="0 0 24 24" className="w-2.5 h-2.5 shrink-0" fill="#E60023"><path d={PIN_LOGO_PATH}/></svg>
          </div>

          {/* Timestamp — bottom right */}
          {createdAt && (
            <div className="absolute bottom-1.5 right-1.5 pointer-events-none">
              <span className="text-[10px] text-white font-medium leading-none" style={{ textShadow: "0 1px 4px rgba(0,0,0,0.9)" }}>
                {format(new Date(createdAt), "h:mm a")}
              </span>
            </div>
          )}
        </div>
      </div>

      {open && pinData && (
        <PinterestPlayer
          pinId={pinData.pinId}
          title={pinData.title}
          thumbnailUrl={pinData.thumbnail_url}
          pinUrl={pinData.pinUrl}
          authorName={pinData.author_name}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};
