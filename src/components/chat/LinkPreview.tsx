import { useState, useEffect } from "react";
import { ExternalLink } from "lucide-react";

type PreviewData = { title?: string; description?: string; imageUrl?: string; siteName?: string };

export const LinkPreviewCard = ({ url, hideOnFail = false }: { url: string; hideOnFail?: boolean }) => {
  const [data, setData] = useState<PreviewData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const key = `lp2_${url}`;
    const cached = sessionStorage.getItem(key);
    if (cached) {
      try { const p = JSON.parse(cached); if (p === null) { setFailed(true); } else { setData(p); } return; }
      catch {}
    }
    fetch(`https://api.microlink.io/?url=${encodeURIComponent(url)}`)
      .then(r => r.json())
      .then(json => {
        if (json.status === "success" && json.data) {
          const p: PreviewData = {
            title: json.data.title || undefined,
            description: json.data.description || undefined,
            imageUrl: json.data.image?.url || json.data.screenshot?.url || undefined,
            siteName: json.data.publisher || json.data.author || undefined,
          };
          sessionStorage.setItem(key, JSON.stringify(p));
          setData(p);
        } else {
          sessionStorage.setItem(key, "null");
          setFailed(true);
        }
      })
      .catch(() => { sessionStorage.setItem(key, "null"); setFailed(true); });
  }, [url]);

  if (failed || (!data && data !== null)) {
    if (hideOnFail) return null;
    return <a href={url} target="_blank" rel="noopener noreferrer" className="text-white underline decoration-white/40 hover:decoration-white transition-colors break-all">{url}</a>;
  }

  if (!data) {
    if (hideOnFail) return null;
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="text-white underline decoration-white/40 hover:decoration-white transition-colors break-all">{url}</a>
    );
  }

  let hostname = url;
  try { hostname = new URL(url).hostname.replace("www.", ""); } catch {}

  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="block no-underline mt-1.5 mb-0.5">
      <div className="rounded-xl overflow-hidden border border-white/10 max-w-[280px] bg-black/30 hover:bg-black/50 transition-colors">
        {data.imageUrl && (
          <img src={data.imageUrl} alt="" className="w-full object-cover" style={{ maxHeight: 140 }} onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
        )}
        <div className="px-3 py-2">
          <div className="flex items-center gap-1.5 mb-1">
            <ExternalLink className="w-2.5 h-2.5 text-white/30 shrink-0" />
            <span className="text-[10px] text-white/40 truncate">{data.siteName || hostname}</span>
          </div>
          {data.title && <p className="text-xs font-semibold text-white leading-snug line-clamp-2">{data.title}</p>}
          {data.description && <p className="text-[10px] text-white/50 mt-0.5 line-clamp-2 leading-snug">{data.description}</p>}
        </div>
      </div>
    </a>
  );
};
