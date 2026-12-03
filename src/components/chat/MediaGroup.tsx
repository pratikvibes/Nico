import { Play, EyeOff } from "lucide-react";
import type { Message } from "./types";
import { isSpoilerRevealed, revealSpoiler } from "@/lib/spoilerState";
import { useState, useCallback } from "react";

interface Props {
  items: Message[]; // all share a group_id; images and/or videos only
  onOpen: (m: Message) => void;
}

// WhatsApp-style grid layouts:
//   1 → single
//   2 → 2 col
//   3 → 1 big + 2 stacked
//   4+ → 2x2 with "+N" overlay on the 4th
export const MediaGroup = ({ items, onOpen }: Props) => {
  const n = items.length;
  if (n === 0) return null;
  if (n === 1) {
    return (
      <div className="rounded-xl overflow-hidden max-w-[260px]">
        <Cell m={items[0]} onOpen={onOpen} className="aspect-square" />
      </div>
    );
  }
  if (n === 2) {
    return (
      <div className="grid grid-cols-2 gap-0.5 rounded-xl overflow-hidden max-w-[280px]">
        {items.map((m) => <Cell key={m.id} m={m} onOpen={onOpen} className="aspect-square" />)}
      </div>
    );
  }
  if (n === 3) {
    return (
      <div className="grid grid-cols-2 gap-0.5 rounded-xl overflow-hidden max-w-[300px]" style={{ gridTemplateRows: "1fr 1fr" }}>
        <div className="row-span-2"><Cell m={items[0]} onOpen={onOpen} className="h-full min-h-[180px]" /></div>
        <Cell m={items[1]} onOpen={onOpen} className="aspect-square" />
        <Cell m={items[2]} onOpen={onOpen} className="aspect-square" />
      </div>
    );
  }
  const shown = items.slice(0, 4);
  const extra = n - 4;
  return (
    <div className="grid grid-cols-2 gap-0.5 rounded-xl overflow-hidden max-w-[300px]">
      {shown.map((m, i) => (
        <div key={m.id} className="relative">
          <Cell m={m} onOpen={onOpen} className="aspect-square" />
          {i === 3 && extra > 0 && (
            <button
              onClick={(e) => { e.stopPropagation(); onOpen(items[shown.length]); }}
              className="absolute inset-0 bg-black/55 text-white text-2xl font-semibold flex items-center justify-center"
            >+{extra}</button>
          )}
        </div>
      ))}
    </div>
  );
};

const Cell = ({ m, onOpen, className = "" }: { m: Message; onOpen: (m: Message) => void; className?: string }) => {
  const isVideo = m.file_type === "video";
  const isSpoiler = (m as Message & { is_spoiler?: boolean }).is_spoiler;
  const [revealed, setRevealed] = useState(() => !isSpoiler || isSpoilerRevealed(m.id));

  const handleClick = useCallback(() => {
    if (isSpoiler && !revealed) {
      revealSpoiler(m.id);
      setRevealed(true);
      return;
    }
    onOpen(m);
  }, [isSpoiler, revealed, m, onOpen]);

  if (!m.image_url) return null;

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`relative overflow-hidden bg-black/20 w-full ${className}`}
    >
      {isVideo ? (
        <video src={m.image_url} className="w-full h-full object-cover" preload="metadata" muted />
      ) : (
        <img
          src={m.image_url}
          alt=""
          loading="lazy"
          className={`w-full h-full object-cover transition-all ${revealed ? "" : "blur-2xl scale-110"}`}
          onContextMenu={async (e) => {
            if (!revealed) return;
            e.preventDefault();
            const { copyImageToClipboard } = await import("@/lib/mediaActions");
            copyImageToClipboard(m.image_url!);
          }}
        />
      )}
      {isVideo && revealed && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-12 h-12 rounded-full bg-black/60 flex items-center justify-center">
            <Play className="w-6 h-6 text-white fill-white" />
          </div>
        </div>
      )}
      {isSpoiler && !revealed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-white pointer-events-none">
          <EyeOff className="w-6 h-6" />
          <span className="text-xs font-medium">Tap to reveal</span>
        </div>
      )}
    </button>
  );
};
