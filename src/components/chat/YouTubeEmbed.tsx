import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { format } from "date-fns";
import { extractYouTubeInfo } from "./utils";

// ─── YouTube Player Portal ─────────────────────────────────────────────────────
const YouTubePlayer = ({ videoId, isShort, onClose }: { videoId: string; isShort: boolean; onClose: () => void }) => {
  const isMobile = window.innerWidth < 640;
  const initW = isShort
    ? (isMobile ? Math.min(window.innerWidth - 16, 240) : 320)
    : (isMobile ? Math.min(window.innerWidth - 16, 340) : 560);
  const initH = Math.round(initW * (isShort ? 16 / 9 : 9 / 16));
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
    if ((e.target as HTMLElement).closest(".yt-resize-handle")) return;
    dragging.current = true;
    const client = "touches" in e ? e.touches[0] : e;
    dragOffset.current = { x: client.clientX - pos.x, y: client.clientY - pos.y };
    e.preventDefault();
  };

  useEffect(() => {
    const onMove = (e: MouseEvent | TouchEvent) => {
      const client = "touches" in e ? (e as TouchEvent).touches[0] : e as MouseEvent;
      if (dragging.current) {
        const nx = Math.max(0, Math.min(window.innerWidth - size.w, client.clientX - dragOffset.current.x));
        const ny = Math.max(0, Math.min(window.innerHeight - size.h, client.clientY - dragOffset.current.y));
        setPos({ x: nx, y: ny });
      }
      if (resizing.current) {
        const dw = client.clientX - resizeStart.current.x;
        const nw = Math.max(isShort ? 160 : 240, Math.min(window.innerWidth - pos.x - 8, resizeStart.current.w + dw));
        const nh = Math.round(nw * (isShort ? 16 / 9 : 9 / 16));
        setSize({ w: nw, h: nh });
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
  }, [pos.x, size.w, isShort]);

  const onResizeStart = (e: React.MouseEvent | React.TouchEvent) => {
    resizing.current = true;
    const client = "touches" in e ? e.touches[0] : e;
    resizeStart.current = { x: client.clientX, y: client.clientY, w: size.w, h: size.h };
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
      <div
        className="flex items-center justify-between px-2.5 cursor-grab active:cursor-grabbing"
        style={{ height: HEADER_H, background: "hsl(var(--background))", borderBottom: "1px solid hsl(var(--primary) / 0.2)", touchAction: "none" }}
        onMouseDown={onDragStart}
        onTouchStart={onDragStart}
      >
        <div className="flex items-center gap-1.5">
          <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" fill="#FF0000"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>
          <span className="text-foreground text-[11px] font-semibold tracking-wide">{isShort ? "Shorts" : "YouTube"}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground text-[9px] hidden sm:block">drag · resize ↘</span>
          <button
            onClick={onClose}
            className="w-5 h-5 rounded-full flex items-center justify-center transition-colors hover:bg-white/10"
            style={{ color: "hsl(var(--muted-foreground))" }}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="relative" style={{ height: size.h, background: "#000" }}>
        <iframe
          src={`https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0${isShort ? "&loop=1" : ""}`}
          style={{ width: "100%", height: "100%", border: "none", display: "block" }}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
        <div
          className="yt-resize-handle absolute bottom-0 right-0 w-8 h-8 cursor-se-resize flex items-end justify-end pb-1.5 pr-1.5 z-10"
          style={{ touchAction: "none" }}
          onMouseDown={onResizeStart}
          onTouchStart={onResizeStart}
        >
          <svg viewBox="0 0 10 10" className="w-3 h-3 opacity-50">
            <path d="M9 1L1 9M9 5L5 9" stroke="white" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
        </div>
      </div>
    </div>,
    document.body
  );
};

export const YouTubeEmbed = ({ url, isMine, createdAt }: { url: string; isMine: boolean; createdAt?: string }) => {
  const [open, setOpen] = useState(false);
  const info = extractYouTubeInfo(url);
  if (!info) return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="text-white underline decoration-white/40 hover:decoration-white transition-colors break-all">{url}</a>
  );
  const { id: videoId, isShort } = info;

  const thumbW = isShort ? 90 : 180;
  const thumbH = isShort ? 160 : 101;
  const thumb = isShort
    ? `https://img.youtube.com/vi/${videoId}/0.jpg`
    : `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

  return (
    <>
      <div className="mt-1 mb-0" style={{ display: "inline-block" }}>
        <div
          className="relative cursor-pointer group/yt overflow-hidden rounded-sm bg-black/20 border border-white/10"
          style={{ width: thumbW, height: thumbH }}
          onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        >
          <img src={thumb} alt="YouTube" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
          <div className="absolute inset-0 bg-black/25 group-hover/yt:bg-black/10 transition-colors" />
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-8 h-8 rounded-full flex items-center justify-center shadow-lg" style={{ background: "#FF0000" }}>
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-white ml-0.5"><path d="M8 5v14l11-7z"/></svg>
            </div>
          </div>
          <div className="absolute bottom-2 left-2 flex items-center gap-1 px-1 py-0.5 rounded" style={{ background: "rgba(0,0,0,0.65)", backdropFilter: "blur(4px)" }}>
            <svg viewBox="0 0 24 24" className="w-2 h-2 fill-white shrink-0"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>
            <span className="text-[8px] text-white font-medium">{isShort ? "Shorts" : "YouTube"}</span>
          </div>
          <div className="absolute bottom-2 right-2">
            <span className="text-[10px] text-white/90 font-medium leading-none" style={{ textShadow: "0 1px 4px rgba(0,0,0,0.9)" }}>{createdAt ? format(new Date(createdAt), "h:mm a") : ""}</span>
          </div>
        </div>
      </div>
      {open && <YouTubePlayer videoId={videoId} isShort={isShort} onClose={() => setOpen(false)} />}
    </>
  );
};
