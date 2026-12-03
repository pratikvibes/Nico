import { useState } from "react";
import { EyeOff } from "lucide-react";
import { isSpoilerRevealed, revealSpoiler } from "@/lib/spoilerState";

interface SpoilerImageProps {
  msgId: string;
  src: string;
  className?: string;
  style?: React.CSSProperties;
  onReveal?: () => void;
}

export const SpoilerImage = ({ msgId, src, className, style, onReveal }: SpoilerImageProps) => {
  const [revealed, setRevealed] = useState(() => isSpoilerRevealed(msgId));

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!revealed) {
      revealSpoiler(msgId);
      setRevealed(true);
    } else if (onReveal) {
      onReveal();
    }
  };

  return (
    <div className="relative inline-block cursor-pointer" onClick={handleClick}>
      <img
        src={src}
        alt="spoiler"
        className={`${className ?? ""} transition-all duration-300 ${revealed ? "" : "blur-2xl scale-105"}`}
        style={style}
      />
      {!revealed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 rounded-lg bg-black/30">
          <EyeOff className="w-7 h-7 text-white drop-shadow" />
          <span className="text-white text-[12px] font-semibold drop-shadow">Tap to reveal</span>
        </div>
      )}
    </div>
  );
};
