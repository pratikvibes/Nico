// Vercel serverless function — GET /api/pinterest-preview?url=<pinterest_or_pin_it_url>
// Resolves pin.it short links and fetches Pinterest oEmbed data server-side.
// No API key required — uses Pinterest's public oEmbed endpoint.

export const config = { runtime: "nodejs" };

export default async function handler(req: any, res: any) {
  // CORS headers so the browser can call this from any origin
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");

  if (req.method === "OPTIONS") {
    return res.status(200).json({});
  }

  const url: string | undefined =
    typeof req.query?.url === "string"
      ? req.query.url
      : new URL(req.url ?? "", "http://localhost").searchParams.get("url") ?? undefined;

  if (!url) {
    return res.status(400).json({ error: "missing url parameter" });
  }

  // SSRF guard: only ever fetch known Pinterest hosts.
  const ALLOWED_HOSTS = new Set([
    "pinterest.com", "www.pinterest.com", "pin.it", "www.pin.it",
    "in.pinterest.com", "uk.pinterest.com", "br.pinterest.com",
    "ru.pinterest.com", "pinterest.ca", "www.pinterest.ca",
    "pinterest.co.uk", "www.pinterest.co.uk",
  ]);
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
      return res.status(400).json({ error: "only Pinterest URLs are allowed" });
    }
  } catch {
    return res.status(400).json({ error: "invalid url" });
  }


  try {
    // Step 1: Follow redirects to resolve pin.it → pinterest.com/pin/ID/
    const headRes = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      },
      signal: AbortSignal.timeout(8000),
    });

    const finalUrl = headRes.url;
    const pinMatch = finalUrl.match(/\/pin\/(\d+)/);

    if (!pinMatch) {
      return res.status(422).json({ error: "could not resolve pin URL from: " + finalUrl });
    }

    const pinUrl = `https://www.pinterest.com/pin/${pinMatch[1]}/`;

    // Step 2: Pinterest oEmbed — returns thumbnail_url, title, author_name, html
    const oembedRes = await fetch(
      `https://www.pinterest.com/oembed.json?url=${encodeURIComponent(pinUrl)}`,
      {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!oembedRes.ok) {
      return res.status(502).json({ error: "Pinterest oEmbed failed: " + oembedRes.status });
    }

    const oembed = await oembedRes.json();

    res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=3600");
    return res.status(200).json({
      pinUrl,
      title: oembed.title ?? null,
      thumbnail_url: oembed.thumbnail_url ?? null,
      author_name: oembed.author_name ?? null,
    });
  } catch (err: any) {
    return res.status(500).json({ error: String(err?.message ?? err) });
  }
}
