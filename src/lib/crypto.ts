// ─── Nico Chat · AES-256-GCM Message Encryption ──────────────────────────────
// Uses the browser's built-in Web Crypto API — zero dependencies.
// Every encrypt() call produces a unique ciphertext (random IV) so identical
// messages look different in the DB / network tab.
//
// HOW IT WORKS:
//   encrypt("hello")  →  "abc123..."  (base64: iv + ciphertext)
//   decrypt("abc123…") →  "hello"
//
// The key material is fetched at runtime from the authenticated `chat-key`
// edge function (server-side secret CHAT_SECRET). It is NEVER bundled into
// the public client JavaScript.
// ─────────────────────────────────────────────────────────────────────────────

import { supabase } from "@/integrations/supabase/client";

// Derive a stable AES-256-GCM CryptoKey from the server-provided secret.
// Result is cached so we only do the fetch + derivation once per session.
let _keyPromise: Promise<CryptoKey> | null = null;
let _secretValue = "";

/** True once an actual server-provided key is available. */
async function hasSecret(): Promise<boolean> {
  await getKey();
  return _secretValue !== "";
}

async function fetchSecret(): Promise<string> {
  try {
    const { data, error } = await supabase.functions.invoke("chat-key");
    if (error || !data?.secret) {
      console.warn("[crypto] chat key unavailable — messages will NOT be encrypted.");
      return "";
    }
    _secretValue = data.secret as string;
    return _secretValue;
  } catch {
    return "";
  }
}

function getKey(): Promise<CryptoKey> {
  if (_keyPromise) return _keyPromise;
  _keyPromise = (async () => {
    const SECRET = await fetchSecret();
    const enc = new TextEncoder();
    // Import raw secret as PBKDF2 key material
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      enc.encode(SECRET || "fallback-no-secret"),
      "PBKDF2",
      false,
      ["deriveKey"],
    );
    // Derive AES-256-GCM key — fixed salt keeps it deterministic across sessions
    return crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: enc.encode("nest-chat-salt-v1"),
        iterations: 100_000,
        hash: "SHA-256",
      },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  })();
  return _keyPromise;
}

// Convert ArrayBuffer → base64 string
// NOTE: Do NOT use spread (...new Uint8Array(buf)) — it hits the JS engine's
// max-argument-count limit for large messages and throws a RangeError.
function bufToB64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

// Convert base64 string → Uint8Array
function b64ToBuf(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}

// ── Special prefixes that must NOT be encrypted ───────────────────────────────
// These are internal system messages used by game logic, calls, etc.
const SKIP_PREFIXES = [
  "__GAME__:",
  "__LEADERBOARD__",
  "__CALL_STARTED__",
  "__CALL_JOINED__",
  "__GROUP__:",
];

function shouldSkip(content: string | null): boolean {
  if (!content) return true;
  return SKIP_PREFIXES.some(p => content.startsWith(p));
}

// ── encrypt ───────────────────────────────────────────────────────────────────
// Returns a base64 string: [12-byte IV][ciphertext]
// Returns the original string unchanged if encryption is skipped.
export async function encrypt(plaintext: string | null): Promise<string | null> {
  if (!plaintext || shouldSkip(plaintext)) return plaintext;
  if (!(await hasSecret())) return plaintext;
  try {
    const key = await getKey();
    const iv  = crypto.getRandomValues(new Uint8Array(12)); // 96-bit IV for AES-GCM
    const enc = new TextEncoder();
    const cipherBuf = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      enc.encode(plaintext),
    );
    // Prepend IV to ciphertext so we can extract it on decrypt
    const combined = new Uint8Array(iv.byteLength + cipherBuf.byteLength);
    combined.set(iv, 0);
    combined.set(new Uint8Array(cipherBuf), iv.byteLength);
    return "enc:" + bufToB64(combined.buffer);
  } catch (e) {
    console.error("[crypto] encrypt failed:", e);
    return plaintext; // fallback: send plain
  }
}

// ── decrypt ───────────────────────────────────────────────────────────────────
// Accepts a base64 "enc:..." string and returns the original plaintext.
// If the string is not encrypted (old message / system message), returns as-is.
export async function decrypt(ciphertext: string | null): Promise<string | null> {
  if (!ciphertext) return ciphertext;
  if (!(await hasSecret())) return ciphertext;
  if (!ciphertext.startsWith("enc:")) return ciphertext; // not encrypted, pass through
  try {
    const key     = await getKey();
    const data    = b64ToBuf(ciphertext.slice(4)); // strip "enc:" prefix
    const iv      = data.slice(0, 12);
    const payload = data.slice(12);
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      payload,
    );
    return new TextDecoder().decode(plainBuf);
  } catch (e) {
    console.error("[crypto] decrypt failed:", e);
    return ciphertext; // fallback: show raw (won't be pretty but won't crash)
  }
}

// ── decryptMessage ────────────────────────────────────────────────────────────
// Convenience wrapper — decrypts the content field of a full message object.
export async function decryptMessage<T extends { content: string | null }>(
  msg: T,
): Promise<T> {
  return { ...msg, content: await decrypt(msg.content) };
}

// ── decryptMessages ───────────────────────────────────────────────────────────
// Batch decrypt an array of messages in parallel.
export async function decryptMessages<T extends { content: string | null }>(
  msgs: T[],
): Promise<T[]> {
  return Promise.all(msgs.map(decryptMessage));
}