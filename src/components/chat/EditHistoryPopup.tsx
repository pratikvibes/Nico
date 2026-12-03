import { useState, useEffect, useMemo } from "react";
import { History, X } from "lucide-react";
import { format } from "date-fns";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import type { EditHistory } from "./types";

const EDIT_POPUP_W = 256;
const EDIT_POPUP_H = 260;

// ─── Smart Edit History Popup ─────────────────────────────────────────────────
export const EditHistoryInlinePopup = ({ messageId, currentContent, isMine, anchorRect, onClose }: {
  messageId: string;
  currentContent: string | null;
  isMine: boolean;
  anchorRect: DOMRect | null;
  onClose: () => void;
}) => {
  const [history, setHistory] = useState<EditHistory[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.from("message_edit_history")
      .select("*")
      .eq("message_id", messageId)
      .order("edited_at", { ascending: false })
      .then(({ data }) => {
        if (data) setHistory(data as EditHistory[]);
        setLoading(false);
      });
  }, [messageId]);

  const style = useMemo((): React.CSSProperties => {
    if (!anchorRect) return { display: "none" };
    const GAP = 8;
    const spaceAbove = anchorRect.top;
    const spaceBelow = window.innerHeight - anchorRect.bottom;
    const openAbove = spaceAbove >= EDIT_POPUP_H || spaceAbove > spaceBelow;

    const result: React.CSSProperties = { position: "fixed", width: EDIT_POPUP_W, zIndex: 991 };

    if (openAbove) {
      result.bottom = window.innerHeight - anchorRect.top + GAP;
    } else {
      result.top = anchorRect.bottom + GAP;
    }

    if (isMine) {
      const rightFromEdge = window.innerWidth - anchorRect.right;
      result.right = Math.max(8, rightFromEdge);
    } else {
      let left = anchorRect.left;
      if (left + EDIT_POPUP_W > window.innerWidth - 8) left = window.innerWidth - EDIT_POPUP_W - 8;
      result.left = Math.max(8, left);
    }

    return result;
  }, [anchorRect, isMine]);

  const openAbove = anchorRect
    ? (anchorRect.top >= EDIT_POPUP_H || anchorRect.top > window.innerHeight - anchorRect.bottom)
    : true;

  return (
    <>
      <div className="fixed inset-0 z-[990]" onClick={onClose} />
      <div
        style={style}
        onClick={(e) => e.stopPropagation()}
        className="animate-in fade-in zoom-in-95 duration-150"
        data-open-above={openAbove}
      >
        <div className="bg-gray-900/97 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-white/10">
            <div className="flex items-center gap-1.5">
              <History className="w-3 h-3 text-purple-400" />
              <span className="text-[11px] font-semibold text-purple-300">Edit History</span>
            </div>
            <button onClick={onClose} className="w-5 h-5 flex items-center justify-center rounded-full hover:bg-white/10 transition-colors">
              <X className="w-3 h-3 text-white/50" />
            </button>
          </div>

          <div className="max-h-52 overflow-y-auto">
            <div className="px-3 py-2 border-b border-white/5">
              <p className="text-[9px] text-purple-400 font-bold uppercase tracking-wider mb-1">Current</p>
              <p className="text-[11px] text-white leading-relaxed">{currentContent || "(empty)"}</p>
            </div>
            {loading ? (
              <div className="px-3 py-3 text-center">
                <div className="w-4 h-4 border-2 border-purple-500/30 border-t-purple-400 rounded-full animate-spin mx-auto" />
              </div>
            ) : history.length === 0 ? (
              <p className="text-[10px] text-white/30 text-center py-3">No previous versions</p>
            ) : (
              history.map((h, idx) => (
                <div key={h.id} className={`px-3 py-2 ${idx < history.length - 1 ? "border-b border-white/5" : ""}`}>
                  <p className="text-[9px] text-white/40 mb-0.5">{format(new Date(h.edited_at), "MMM d, h:mm a")}</p>
                  <p className="text-[11px] text-white/70 leading-relaxed line-through decoration-white/30">{h.old_content || "(empty)"}</p>
                </div>
              ))
            )}
          </div>
        </div>
        {/* Tail pointer */}
        <div
          className={`absolute w-3 h-3 bg-gray-900/97 border-white/10 rotate-45
            ${openAbove ? "bottom-[-6px] border-r border-b" : "top-[-6px] border-l border-t"}
            ${isMine ? "right-4" : "left-4"}`}
        />
      </div>
    </>
  );
};

// ─── Keep stub so old imports don't break ─────────────────────────────────────
export const EditHistoryDialog = ({ messageId, currentContent, open, onClose }: {
  messageId: string; currentContent: string | null; open: boolean; onClose: () => void;
}) => {
  if (!open) return null;
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-card border-border max-w-sm z-[9999]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm">
            <History className="w-4 h-4 text-primary" /> Edit History
          </DialogTitle>
        </DialogHeader>
        <EditHistoryInlinePopup messageId={messageId} currentContent={currentContent} isMine={true} anchorRect={new DOMRect(0, 0, 0, 0)} onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
};
