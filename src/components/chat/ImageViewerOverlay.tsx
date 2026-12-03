import { X, Download, CornerUpLeft, Copy } from "lucide-react";
import { downloadFile, copyImageToClipboard } from "@/lib/mediaActions";

interface Props {
  url: string;
  type: string; // "image" | "video"
  onClose: () => void;
  onReply?: () => void;
}

/** Fullscreen image / video viewer with WhatsApp-style action bar
 *  (Save · Reply · Copy). Replaces the old bare MediaViewer for media bubbles. */
export const ImageViewerOverlay = ({ url, type, onClose, onReply }: Props) => {
  const isVideo = type === "video";

  return (
    <div
      className="fixed inset-0 z-[99999] bg-black/95 flex flex-col"
      onContextMenu={async (e) => {
        // Right-click on the backdrop → copy image (browsers normally only copy URL)
        if (!isVideo) {
          e.preventDefault();
          await copyImageToClipboard(url);
        }
      }}
    >
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-b from-black/70 to-transparent z-10">
        <button onClick={onClose} className="text-white/80 hover:text-white p-2 rounded-full hover:bg-white/10">
          <X className="w-6 h-6" />
        </button>
        <div className="flex items-center gap-1">
          {onReply && (
            <button
              onClick={() => { onReply(); onClose(); }}
              className="p-2.5 text-white/80 hover:text-white rounded-full hover:bg-white/15 transition-colors"
              title="Reply"
            >
              <CornerUpLeft className="w-5 h-5" />
            </button>
          )}
          {!isVideo && (
            <button
              onClick={() => copyImageToClipboard(url)}
              className="flex items-center gap-1.5 text-white/90 hover:text-white px-3 py-2 rounded-full hover:bg-white/10 text-sm"
              title="Copy image"
            >
              <Copy className="w-5 h-5" /> Copy
            </button>
          )}
          <button
            onClick={() => downloadFile(url)}
            className="flex items-center gap-1.5 text-white/90 hover:text-white px-3 py-2 rounded-full hover:bg-white/10 text-sm"
            title="Save to device"
          >
            <Download className="w-5 h-5" /> Save
          </button>
        </div>
      </div>

      {/* Media — click outside media closes */}
      <div className="flex-1 flex items-center justify-center px-4 pb-4" onClick={onClose}>
        <div onClick={(e) => e.stopPropagation()} className="max-w-[95vw] max-h-[85vh]">
          {isVideo ? (
            <video src={url} controls autoPlay className="max-w-full max-h-[85vh] rounded-lg" />
          ) : (
            <img
              src={url}
              alt="media"
              className="max-w-full max-h-[85vh] object-contain rounded-lg"
              onContextMenu={(e) => { e.preventDefault(); copyImageToClipboard(url); }}
            />
          )}
        </div>
      </div>
    </div>
  );
};
