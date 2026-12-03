import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { format } from "date-fns";
import { extractInstagramInfo } from "./utils";

// ─── Instagram media hook (calls Microlink.io — free, no API key) ─────────────
type IGData = {
  shortcode: string;
  thumbnail_url: string | null;
  video_url: string | null;
  username: string | null;
  caption: string | null;
  like_count: number | null;
};

const igCache = new Map<string, IGData>();
const igInflight = new Map<string, Promise<IGData | null>>();

export const useInstagramData = (url: string) => {
  const [data, setData] = useState<IGData | null>(() => igCache.get(url) ?? null);
  const [loading, setLoading] = useState<boolean>(!igCache.has(url));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (igCache.has(url)) {
      setData(igCache.get(url)!);
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);

    const endpoint = `https://api.microlink.io/?url=${encodeURIComponent(url)}&video=true`;

    let p = igInflight.get(url);
    if (!p) {
      p = fetch(endpoint)
        .then(async (r) => {
          const j = await r.json().catch(() => ({}));
          if (!r.ok || j?.status !== "success") throw new Error(j?.message || `HTTP ${r.status}`);
          const md = j.data || {};
          const shortcodeMatch = url.match(/instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:p|reels?|tv)\/([A-Za-z0-9_-]+)/);
          const rawThumb: string | null =
            md?.screenshot?.url ??
            md?.video?.thumbnailUrl ??
            md?.image?.url ??
            md?.logo?.url ??
            null;
          const proxiedThumb = rawThumb
            ? `https://images.weserv.nl/?url=${encodeURIComponent(rawThumb)}&w=360&output=webp&il`
            : null;
          const d: IGData = {
            shortcode: shortcodeMatch?.[1] ?? "",
            thumbnail_url: proxiedThumb,
            video_url: md?.video?.url ?? md?.video?.src ?? null,
            username: md?.author ?? (md?.title ? String(md.title).split(" on Instagram")[0].replace(/^.*\(@?([\w.]+)\).*$/, "$1") || null : null),
            caption: md?.description ?? null,
            like_count: null,
          };
          igCache.set(url, d);
          return d;
        })
        .finally(() => {
          igInflight.delete(url);
        });
      igInflight.set(url, p as Promise<IGData | null>);
    }

    p.then((d) => {
      if (cancelled) return;
      setData(d);
      setLoading(false);
    }).catch((e) => {
      if (cancelled) return;
      setError(e?.message || "Failed to load");
      setLoading(false);
    });

    return () => { cancelled = true; };
  }, [url]);

  return { data, loading, error };
};

// ─── Instagram Player Portal ───────────────────────────────────────────────────
export const InstagramPlayer = ({
  url,
  videoUrl,
  thumbnailUrl,
  onClose,
}: {
  url: string;
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
  onClose: () => void;
}) => {
  const isMobile = window.innerWidth < 640;
  const initW = isMobile ? Math.min(window.innerWidth - 16, 320) : 340;
  const initH = Math.round(initW * 16 / 9);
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
    if ((e.target as HTMLElement).closest(".ig-resize-handle")) return;
    dragging.current = true;
    const c = "touches" in e ? e.touches[0] : e;
    dragOffset.current = { x: c.clientX - pos.x, y: c.clientY - pos.y };
    e.preventDefault();
  };

  useEffect(() => {
    const onMove = (e: MouseEvent | TouchEvent) => {
      const c = "touches" in e ? (e as TouchEvent).touches[0] : (e as MouseEvent);
      if (dragging.current) {
        const nx = Math.max(0, Math.min(window.innerWidth - size.w, c.clientX - dragOffset.current.x));
        const ny = Math.max(0, Math.min(window.innerHeight - size.h, c.clientY - dragOffset.current.y));
        setPos({ x: nx, y: ny });
      }
      if (resizing.current) {
        const dw = c.clientX - resizeStart.current.x;
        const nw = Math.max(220, Math.min(window.innerWidth - pos.x - 8, resizeStart.current.w + dw));
        const nh = Math.round(nw * 16 / 9);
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
  }, [pos.x, size.w]);

  const onResizeStart = (e: React.MouseEvent | React.TouchEvent) => {
    resizing.current = true;
    const c = "touches" in e ? e.touches[0] : e;
    resizeStart.current = { x: c.clientX, y: c.clientY, w: size.w, h: size.h };
    e.stopPropagation();
    e.preventDefault();
  };

  const info = extractInstagramInfo(url);
  const shortcode = info?.id ?? url.split("?")[0].split("/").filter(Boolean).pop() ?? "";
  const fallbackEmbed = info?.kind === "reel"
    ? `https://www.instagram.com/reel/${shortcode}/embed/`
    : `https://www.instagram.com/p/${shortcode}/embed/`;

  const HEADER_H = 32;

  return createPortal(
    <div
      ref={containerRef}
      className="fixed select-none rounded-xl overflow-hidden shadow-2xl"
      style={{ left: pos.x, top: pos.y, width: size.w, zIndex: 99999, border: "1.5px solid hsl(var(--primary) / 0.35)" }}
    >
      <div
        className="flex items-center justify-between px-2.5 cursor-grab active:cursor-grabbing"
        style={{ height: HEADER_H, background: "hsl(var(--background))", borderBottom: "1px solid hsl(var(--primary) / 0.2)", touchAction: "none" }}
        onMouseDown={onDragStart}
        onTouchStart={onDragStart}
      >
        <div className="flex items-center gap-1.5">
          <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" style={{ fill: "url(#ig-hdr-grad)" }}>
            <defs>
              <linearGradient id="ig-hdr-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#f09433"/>
                <stop offset="50%" stopColor="#dc2743"/>
                <stop offset="100%" stopColor="#bc1888"/>
              </linearGradient>
            </defs>
            <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
          </svg>
          <span className="text-[11px] font-semibold tracking-wide" style={{ background: "linear-gradient(135deg,#f09433,#dc2743,#bc1888)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>Instagram</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground text-[9px] hidden sm:block">drag · resize ↘</span>
          <button onClick={onClose} className="w-5 h-5 rounded-full flex items-center justify-center transition-colors hover:bg-white/10" style={{ color: "hsl(var(--muted-foreground))" }}>
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="relative" style={{ height: size.h, background: "#000", overflow: "hidden" }}>
        {videoUrl ? (
          <video
            src={videoUrl}
            poster={thumbnailUrl ?? undefined}
            controls
            autoPlay
            loop
            playsInline
            style={{ width: "100%", height: "100%", objectFit: "contain" }}
          />
        ) : (
          <iframe
            key={fallbackEmbed}
            src={fallbackEmbed}
            style={{ width: "100%", height: "calc(100% + 60px)", border: "none", display: "block", marginTop: -56 }}
            allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
            allowFullScreen
          />
        )}
        <div
          className="ig-resize-handle absolute bottom-0 right-0 w-8 h-8 cursor-se-resize flex items-end justify-end pb-1.5 pr-1.5 z-10"
          style={{ touchAction: "none" }}
          onMouseDown={onResizeStart}
          onTouchStart={onResizeStart}
        >
          <svg viewBox="0 0 10 10" className="w-3 h-3 opacity-70">
            <path d="M9 1L1 9M9 5L5 9" stroke="white" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
        </div>
      </div>
    </div>,
    document.body
  );
};

const IG_LOGO_PATH = "M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z";
const IG_GRADIENT = "linear-gradient(160deg, #f09433, #e6683c, #dc2743, #cc2366, #bc1888)";

export const InstagramEmbed = ({ url, isMine = false, createdAt }: { url: string; isMine?: boolean; createdAt?: string }) => {
  const info = extractInstagramInfo(url);
  const [open, setOpen] = useState(false);
  const { data, loading, error } = useInstagramData(url);
  const [thumbAspect, setThumbAspect] = useState<number | null>(null);

  if (!info) return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="text-white underline decoration-white/40 hover:decoration-white transition-colors break-all">{url}</a>
  );

  // Use thumbnail natural dimensions once loaded; fall back to URL-type guess
  const defaultPortrait = info.kind === "reel" || info.kind === "tv";
  const aspect = thumbAspect ?? (defaultPortrait ? 16 / 9 : 9 / 16); // h / w
  const cardH = 180;
  const cardW = Math.max(72, Math.round(cardH / aspect));
  const label = info.kind === "reel" ? "Reels" : info.kind === "tv" ? "IGTV" : "Post";

  return (
    <>
      <div className="mt-1 mb-0 relative" style={{ display: "inline-block", width: cardW, transition: "width 0.15s" }}>
        <div
          className="relative overflow-hidden rounded-xl cursor-pointer group/ig"
          style={{ width: cardW, height: cardH, border: "none", background: data?.thumbnail_url ? "#000" : IG_GRADIENT, transition: "width 0.15s" }}
          onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        >
          {data?.thumbnail_url && !loading && (
            <img
              src={data.thumbnail_url}
              alt="Instagram thumbnail"
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              onLoad={(e) => {
                const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                if (w && h) setThumbAspect(h / w);
              }}
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
            />
          )}
          <div className="absolute inset-0 bg-black/20 group-hover/ig:bg-black/10 transition-colors pointer-events-none" />

          {loading && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-6 h-6 rounded-full border-2 border-white/30 border-t-white animate-spin" />
            </div>
          )}

          {!loading && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(4px)" }}>
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-white ml-0.5"><path d="M8 5v14l11-7z"/></svg>
              </div>
            </div>
          )}

          {error && !loading && (
            <div className="absolute top-1.5 right-1.5 w-3.5 h-3.5 rounded-full flex items-center justify-center pointer-events-none" style={{ background: "rgba(220,40,40,0.9)" }}>
              <span className="text-white text-[8px] font-bold leading-none">!</span>
            </div>
          )}

          <div className="absolute bottom-1.5 left-1.5 flex items-center p-1 rounded-md pointer-events-none" style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(4px)" }}>
            <svg viewBox="0 0 24 24" className="w-2.5 h-2.5 fill-white shrink-0"><path d={IG_LOGO_PATH}/></svg>
          </div>

          {createdAt && (
            <div className="absolute bottom-1.5 right-1.5 pointer-events-none">
              <span className="text-[10px] text-white font-medium leading-none" style={{ textShadow: "0 1px 4px rgba(0,0,0,0.9)" }}>{format(new Date(createdAt), "h:mm a")}</span>
            </div>
          )}
        </div>
      </div>
      {open && (
        <InstagramPlayer
          url={url}
          videoUrl={data?.video_url ?? null}
          thumbnailUrl={data?.thumbnail_url ?? null}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};
