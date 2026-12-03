import { getSpotifyEmbedUrl, getAppleMusicEmbedUrl } from "./utils";

export const SpotifyCard = ({ url }: { url: string }) => {
  const embedUrl = getSpotifyEmbedUrl(url);
  if (!embedUrl) return <a href={url} target="_blank" rel="noopener noreferrer" className="text-white underline decoration-white/40 hover:decoration-white break-all">{url}</a>;
  return (
    <div className="rounded-xl overflow-hidden my-1.5" style={{ width: 280 }}>
      <iframe
        src={embedUrl}
        width="280"
        height="152"
        frameBorder="0"
        allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
        loading="lazy"
        style={{ borderRadius: 12, display: "block" }}
      />
    </div>
  );
};

export const AppleMusicCard = ({ url }: { url: string }) => {
  const embedUrl = getAppleMusicEmbedUrl(url);
  if (!embedUrl) return <a href={url} target="_blank" rel="noopener noreferrer" className="text-white underline decoration-white/40 hover:decoration-white break-all">{url}</a>;
  return (
    <div className="rounded-xl overflow-hidden my-1.5" style={{ width: 280 }}>
      <iframe
        src={embedUrl}
        width="280"
        height="175"
        frameBorder="0"
        allow="autoplay *; encrypted-media *; fullscreen *; clipboard-write"
        loading="lazy"
        style={{ borderRadius: 12, display: "block", background: "transparent" }}
        sandbox="allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation"
      />
    </div>
  );
};
