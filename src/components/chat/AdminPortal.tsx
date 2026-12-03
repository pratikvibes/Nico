import {
  VolumeX, Volume2 as VolumeOn, Shield, UserPlus, UserMinus,
  Trash2, MessageSquareOff, Image, Film, Layers,
  Gamepad2, File as FileIcon, Database, Sparkles,
} from "lucide-react";
import { StorageIndicator } from "./MediaComponents";

interface AdminPortalProps {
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
  channelId?: string;
}

export const AdminPortal = ({
  isMuted, onMute, onUnmute, onClear, onClearImages, onClearVideos,
  onClearMedia, onClearGames, onClearFiles, onClearAi, onMakeAdmin, onRemoveAdmin,
  otherIsAdmin, otherDisplayName, channelId = "main",
}: AdminPortalProps) => (
  <div className="flex flex-col divide-y divide-white/[0.06]">

    {/* ── Mute / Unmute ── */}
    <div className="px-3 py-3">
      {isMuted ? (
        <button onClick={onUnmute} className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-[11px] font-bold bg-green-500/10 hover:bg-green-500/20 text-green-400 border border-green-500/25 transition-all active:scale-[0.97]">
          <VolumeOn className="w-3.5 h-3.5" /> Unmute {otherDisplayName}
        </button>
      ) : (
        <button onClick={onMute} className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-[11px] font-bold bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/25 transition-all active:scale-[0.97]">
          <VolumeX className="w-3.5 h-3.5" /> Mute {otherDisplayName}
        </button>
      )}
    </div>

    {/* ── Role ── */}
    <div className="px-3 py-3 space-y-2">
      <div className="flex items-center gap-1.5">
        <Shield className="w-3 h-3 text-foreground/40" />
        <span className="text-[9px] font-extrabold text-foreground/40 uppercase tracking-widest">Role</span>
      </div>
      {otherIsAdmin ? (
        <button onClick={onRemoveAdmin} className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-[11px] font-bold bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/25 transition-all active:scale-[0.97]">
          <UserMinus className="w-3.5 h-3.5" /> Remove Admin
        </button>
      ) : (
        <button onClick={onMakeAdmin} className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-[11px] font-bold bg-white/5 hover:bg-white/10 text-foreground/60 hover:text-foreground/90 border border-white/10 transition-all active:scale-[0.97]">
          <UserPlus className="w-3.5 h-3.5" /> Make Admin
        </button>
      )}
    </div>

    {/* ── Clear Chat ── */}
    <div className="px-3 py-3 space-y-2">
      <div className="flex items-center gap-1.5">
        <Trash2 className="w-3 h-3 text-red-400/70" />
        <span className="text-[9px] font-extrabold text-red-400/70 uppercase tracking-widest">Clear Chat</span>
      </div>
      <button onClick={onClear} className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-[11px] font-bold bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/25 transition-all active:scale-[0.97]">
        <MessageSquareOff className="w-3.5 h-3.5" /> All Messages
      </button>
      <div className="grid grid-cols-2 gap-1.5">
        <button onClick={onClearImages} className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] font-medium bg-white/5 hover:bg-white/10 text-foreground/55 hover:text-foreground/80 border border-white/10 transition-all active:scale-95">
          <Image className="w-3 h-3" /> Images
        </button>
        <button onClick={onClearVideos} className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] font-medium bg-white/5 hover:bg-white/10 text-foreground/55 hover:text-foreground/80 border border-white/10 transition-all active:scale-95">
          <Film className="w-3 h-3" /> Videos
        </button>
        <button onClick={onClearMedia} className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] font-medium bg-white/5 hover:bg-white/10 text-foreground/55 hover:text-foreground/80 border border-white/10 transition-all active:scale-95">
          <Layers className="w-3 h-3" /> All Media
        </button>
        <button onClick={onClearGames} className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] font-medium bg-white/5 hover:bg-white/10 text-foreground/55 hover:text-foreground/80 border border-white/10 transition-all active:scale-95">
          <Gamepad2 className="w-3 h-3" /> Games
        </button>
        <button onClick={onClearFiles} className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] font-medium bg-white/5 hover:bg-white/10 text-foreground/55 hover:text-foreground/80 border border-white/10 transition-all active:scale-95">
          <FileIcon className="w-3 h-3" /> Files
        </button>
        <button onClick={onClearAi} className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] font-medium bg-white/5 hover:bg-white/10 text-foreground/55 hover:text-foreground/80 border border-white/10 transition-all active:scale-95">
          <Sparkles className="w-3 h-3" /> AI
        </button>
      </div>
    </div>

    {/* ── Storage ── */}
    <div className="px-3 py-3 space-y-2">
      <div className="flex items-center gap-1.5">
        <Database className="w-3 h-3 text-foreground/40" />
        <span className="text-[9px] font-extrabold text-foreground/40 uppercase tracking-widest">Storage</span>
      </div>
      <StorageIndicator inline={true} />
    </div>

  </div>
);
