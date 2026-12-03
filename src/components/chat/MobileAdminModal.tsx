import { useEffect, useState } from "react";
import { X, Shield } from "lucide-react";
import { AdminPortal } from "./AdminPortal";

interface MobileAdminModalProps {
  open: boolean;
  onClose: () => void;
  buttonRect: DOMRect | null;
  isMuted: boolean;
  onMute: () => void;
  onUnmute: () => void;
  onClear: () => void;
  onClearImages: () => void;
  onClearVideos: () => void;
  onClearMedia: () => void;
  onClearGames: () => void;
  onClearFiles: () => void;
  onClearAi: () => void;
  onMakeAdmin: () => void;
  onRemoveAdmin: () => void;
  otherIsAdmin: boolean;
  otherDisplayName: string;
}

export const MobileAdminModal = ({
  open, onClose, buttonRect,
  isMuted, onMute, onUnmute,
  onClear, onClearImages, onClearVideos, onClearMedia, onClearGames, onClearFiles, onClearAi,
  onMakeAdmin, onRemoveAdmin, otherIsAdmin, otherDisplayName,
}: MobileAdminModalProps) => {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [transformOrigin, setTransformOrigin] = useState("top right");

  useEffect(() => {
    if (open) {
      if (buttonRect) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const panelW = Math.min(vw * 0.92, 380);
        const panelH = Math.min(vh * 0.88, 560);
        const ox = Math.round(buttonRect.left + buttonRect.width / 2 - (vw - panelW) / 2);
        const oy = Math.round(buttonRect.top + buttonRect.height / 2 - (vh - panelH) / 2);
        setTransformOrigin(`${ox}px ${oy}px`);
      }
      setMounted(true);
      const t = setTimeout(() => setVisible(true), 16);
      return () => clearTimeout(t);
    } else {
      setVisible(false);
      const t = setTimeout(() => setMounted(false), 300);
      return () => clearTimeout(t);
    }
  }, [open]);

  if (!mounted) return null;

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center sm:hidden"
      onClick={onClose}
    >
      <div
        className="absolute inset-0 bg-black/60 transition-opacity duration-300"
        style={{ opacity: visible ? 1 : 0 }}
      />
      <div
        className="relative w-[92%] max-w-[380px] rounded-2xl z-10 max-h-[88vh] overflow-y-auto border border-white/10 shadow-2xl"
        style={{
          background: "rgba(8, 5, 16, 0.97)",
          transformOrigin,
          transform: visible ? "scale(1)" : "scale(0.05)",
          opacity: visible ? 1 : 0,
          transition: visible
            ? "transform 300ms cubic-bezier(0.175, 0.885, 0.32, 1.275), opacity 220ms ease"
            : "transform 250ms cubic-bezier(0.4, 0, 1, 1), opacity 200ms ease",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08] rounded-t-2xl">
          <div className="flex items-center gap-2">
            <div className="flex items-center justify-center w-7 h-7 rounded-xl bg-white/[0.07]">
              <Shield className="w-4 h-4 text-foreground/50" />
            </div>
            <span className="text-sm font-bold text-foreground/70 tracking-wide">Admin Panel</span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <AdminPortal
          isMuted={isMuted}
          onMute={onMute} onUnmute={onUnmute}
          onClear={onClear} onClearImages={onClearImages}
          onClearVideos={onClearVideos} onClearMedia={onClearMedia}
          onClearGames={onClearGames} onClearFiles={onClearFiles}
          onClearAi={onClearAi}
          onMakeAdmin={onMakeAdmin} onRemoveAdmin={onRemoveAdmin}
          otherIsAdmin={otherIsAdmin} otherDisplayName={otherDisplayName}
          channelId="mobile"
        />
      </div>
    </div>
  );
};
