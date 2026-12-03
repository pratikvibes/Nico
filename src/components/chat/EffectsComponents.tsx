import { useState, useEffect, useMemo } from "react";

// ─── Emoji Rain Effect ────────────────────────────────────────────────────────
interface RainDrop { id: number; x: number; delay: number; duration: number; size: number; }

export const EmojiRain = ({ emoji, onDone }: { emoji: string; onDone: () => void }) => {
  const drops = useMemo<RainDrop[]>(() => Array.from({ length: 25 }, (_, i) => ({
    id: i, x: Math.random() * 95, delay: Math.random() * 1500, duration: 1800 + Math.random() * 1200, size: 20 + Math.random() * 20,
  })), []);
  useEffect(() => { const t = setTimeout(onDone, 4000); return () => clearTimeout(t); }, [onDone]);
  return (
    <div className="fixed inset-0 pointer-events-none z-[9999] overflow-hidden">
      {drops.map((d) => (
        <div key={d.id} className="moai-rain-drop absolute" style={{ left: `${d.x}%`, top: "-60px", fontSize: `${d.size}px`, animationDelay: `${d.delay}ms`, animationDuration: `${d.duration}ms` }}>{emoji}</div>
      ))}
    </div>
  );
};

// ─── Meme Train Effect ────────────────────────────────────────────────────────
interface MemeTrainItem { id: number; row: number; delay: number; duration: number; size: number; fromLeft: boolean; top: number; }

export const MemeExplosion = ({ word, onDone }: { word: string; onDone: () => void }) => {
  const NUM_ROWS = 5;
  const items = useMemo<MemeTrainItem[]>(() => {
    const result: MemeTrainItem[] = [];
    for (let row = 0; row < NUM_ROWS; row++) {
      const fromLeft = Math.random() > 0.5;
      const itemCount = 6 + Math.floor(Math.random() * 5);
      for (let j = 0; j < itemCount; j++) {
        result.push({
          id: row * 20 + j, row, delay: j * 220 + Math.random() * 80,
          duration: 2800 + Math.random() * 800, size: 18 + Math.random() * 22,
          fromLeft, top: 8 + row * 18 + Math.random() * 4,
        });
      }
    }
    return result;
  }, []);
  useEffect(() => { const t = setTimeout(onDone, 5500); return () => clearTimeout(t); }, [onDone]);
  const displayWord = word.charAt(0).toUpperCase() + word.slice(1);
  return (
    <div className="fixed inset-0 pointer-events-none z-[9999] overflow-hidden">
      {items.map((item) => (
        <div key={item.id} className="meme-train-item absolute text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]"
          style={{ top: `${item.top}%`, fontSize: `${item.size}px`, animationDelay: `${item.delay}ms`, animationDuration: `${item.duration}ms`, "--from-left": item.fromLeft ? "1" : "0" } as React.CSSProperties}>
          {displayWord}
        </div>
      ))}
    </div>
  );
};

// ─── Effect Toggle Button ──────────────────────────────────────────────────────
interface EffectToggleProps {
  enabled: boolean;
  onToggle: () => void;
  label: string;
  icon?: React.ReactNode;
}

export const EffectToggleButton = ({ enabled, onToggle, label, icon }: EffectToggleProps) => (
  <button
    onClick={onToggle}
    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-[11px] font-semibold transition-all duration-200 active:scale-[0.98] ${
      enabled
        ? "bg-green-500/15 border-green-500/40 text-green-400 hover:bg-green-500/25"
        : "bg-red-500/10 border-red-500/30 text-red-400 hover:bg-red-500/20"
    }`}
  >
    <div className="flex items-center gap-2">
      {icon && icon}
      <span>{label}</span>
    </div>
    <span className={`text-[9px] px-2 py-0.5 rounded-full font-bold ${
      enabled ? "bg-green-500/20 text-green-300" : "bg-red-500/20 text-red-300"
    }`}>
      {enabled ? "ON" : "OFF"}
    </span>
  </button>
);
