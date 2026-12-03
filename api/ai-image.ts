// Vercel serverless function — POST /api/ai-image
// Generates an image via Gemini's image generation model.
// Returns { imageBase64: string } — PNG in base64 — or { error } on failure.
//
// Required environment variables (Vercel → Project → Settings → Environment Variables):
//   GEMINI_API_KEY         = <your key from https://aistudio.google.com/apikey>
//   VITE_SUPABASE_URL      = <your Supabase project URL>
//   VITE_SUPABASE_ANON_KEY = <your Supabase anon key>
//
// Trigger in chat: @ai image: <description>  or  @ai draw <description>

import { verifySupabaseUser } from "./_verifyUser.js";

export const config = { runtime: "nodejs" };

const GEMINI_IMAGE_MODEL = "gemini-2.0-flash-preview-image-generation";

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  // Require a REAL, signature-verified Supabase session token.
  const authHeader: string = req.headers?.authorization ?? "";
  const user = await verifySupabaseUser(authHeader);
  if (!user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server" });
    return;
  }

  let body: { prompt?: string };
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body ?? {});
  } catch {
    res.status(400).json({ error: "Invalid JSON body" });
    return;
  }

  const prompt = (body.prompt ?? "").toString().trim();
  if (!prompt) {
    res.status(400).json({ error: "Missing prompt" });
    return;
  }
  if (prompt.length > 1000) {
    res.status(400).json({ error: "Prompt too long (max 1000 chars)" });
    return;
  }

  try {
    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_IMAGE_MODEL}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseModalities: ["IMAGE"] },
        }),
      },
    );

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      console.error("Gemini image API error", geminiRes.status, errText);
      if (geminiRes.status === 429) {
        // RetryInfo in error details → temporary rate limit; absence → monthly quota exhausted.
        let hasRetryInfo = false;
        try {
          const errJson = JSON.parse(errText);
          const details: any[] = errJson?.error?.details ?? [];
          hasRetryInfo = details.some((d: any) =>
            typeof d["@type"] === "string" && d["@type"].includes("RetryInfo"),
          );
        } catch { /* not JSON — treat conservatively as quota */ }
        res.status(429).json({ error: hasRetryInfo ? "rate_limited" : "quota_exceeded" });
      } else {
        res.status(502).json({ error: "AI image provider error" });
      }
      return;
    }

    const data = await geminiRes.json();
    const parts: any[] = data?.candidates?.[0]?.content?.parts ?? [];
    const imagePart = parts.find((p: any) => p.inlineData?.mimeType?.startsWith("image/"));

    if (!imagePart?.inlineData?.data) {
      console.error("Gemini returned no image data", JSON.stringify(data).slice(0, 500));
      res.status(502).json({ error: "AI returned no image" });
      return;
    }

    res.status(200).json({ imageBase64: imagePart.inlineData.data });
  } catch (err) {
    console.error("ai-image handler failed", err);
    res.status(500).json({ error: "Internal error" });
  }
}
