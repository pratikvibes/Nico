// Vercel serverless function — POST /api/ai-reply
// Keeps API keys server-side (never shipped to the browser).
// Tries Groq first (fast, generous free tier), falls back to Gemini if
// Groq fails. Order is Groq-first because Gemini's free tier on this
// project reports a hard 0 quota (RESOURCE_EXHAUSTED on every call), so
// trying it first would just waste a round trip on every single message.
//
// Required environment variables (Vercel → Project → Settings → Environment Variables):
//   GROQ_API_KEY           = <your Groq API key from https://console.groq.com/keys>
//   GEMINI_API_KEY         = <your Gemini API key from https://aistudio.google.com/apikey> (optional fallback)
//   VITE_SUPABASE_URL      = <your Supabase project URL>
//   VITE_SUPABASE_ANON_KEY = <your Supabase anon key>

import { verifySupabaseUser } from "./_verifyUser.js";

export const config = { runtime: "nodejs" };

const GEMINI_MODEL = "gemini-2.0-flash";
const GROQ_MODEL = "llama-3.3-70b-versatile";

interface AiReplyRequestBody {
  prompt?: string;
  history?: { role: "user" | "model"; text: string }[];
}

async function callGroq(groqKey: string, prompt: string, history: { role: string; text: string }[]) {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${groqKey}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [
        ...history.map((h) => ({
          role: h.role === "model" ? "assistant" : "user",
          content: String(h.text).slice(0, 2000),
        })),
        { role: "user", content: prompt },
      ],
      max_tokens: 512,
      temperature: 0.8,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    console.error("Groq API error", res.status, errText);
    return { ok: false as const, status: res.status === 429 ? 429 : 502, reason: res.status === 429 ? "rate_limited" as const : null };
  }

  const data = await res.json();
  const reply: string = data?.choices?.[0]?.message?.content ?? "";
  if (!reply) return { ok: false as const, status: 502, reason: null };
  return { ok: true as const, reply: reply.trim() };
}

async function callGemini(apiKey: string, prompt: string, history: { role: string; text: string }[]) {
  const contents = [
    ...history.map((h) => ({
      role: h.role === "model" ? "model" : "user",
      parts: [{ text: String(h.text).slice(0, 2000) }],
    })),
    { role: "user", parts: [{ text: prompt }] },
  ];

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents, generationConfig: { maxOutputTokens: 512, temperature: 0.8 } }),
    },
  );

  if (!res.ok) {
    const errText = await res.text();
    console.error("Gemini API error", res.status, errText);
    if (res.status === 429) {
      let hasRetryInfo = false;
      try {
        const errJson = JSON.parse(errText);
        const details: any[] = errJson?.error?.details ?? [];
        hasRetryInfo = details.some((d: any) => typeof d["@type"] === "string" && d["@type"].includes("RetryInfo"));
      } catch { /* not JSON — treat conservatively as quota */ }
      return { ok: false as const, status: 429, reason: hasRetryInfo ? "rate_limited" as const : "quota_exceeded" as const };
    }
    return { ok: false as const, status: 502, reason: null };
  }

  const data = await res.json();
  const reply: string = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join("") ?? "";
  if (!reply) return { ok: false as const, status: 502, reason: null };
  return { ok: true as const, reply: reply.trim() };
}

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

  const groqKey = process.env.GROQ_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;
  if (!groqKey && !geminiKey) {
    res.status(500).json({ error: "Neither GROQ_API_KEY nor GEMINI_API_KEY is configured on the server" });
    return;
  }

  let body: AiReplyRequestBody;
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
  if (prompt.length > 4000) {
    res.status(400).json({ error: "Prompt too long" });
    return;
  }

  const history = Array.isArray(body.history) ? body.history.slice(-10) : [];

  try {
    let lastFailure: { status: number; reason: "rate_limited" | "quota_exceeded" | null } | null = null;

    if (groqKey) {
      const gq = await callGroq(groqKey, prompt, history);
      if (gq.ok) {
        res.status(200).json({ reply: gq.reply, provider: "groq" });
        return;
      }
      lastFailure = { status: gq.status, reason: gq.reason };
    }

    if (geminiKey) {
      const gm = await callGemini(geminiKey, prompt, history);
      if (gm.ok) {
        res.status(200).json({ reply: gm.reply, provider: "gemini" });
        return;
      }
      lastFailure = { status: gm.status, reason: gm.reason };
    }

    // Both providers (whichever were configured) failed.
    if (lastFailure?.status === 429) {
      res.status(429).json({ error: lastFailure.reason ?? "rate_limited" });
    } else {
      res.status(502).json({ error: "AI provider error" });
    }
  } catch (err) {
    console.error("ai-reply handler failed", err);
    res.status(500).json({ error: "Internal error" });
  }
}
