import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Eye, EyeOff, Check, X, Shield, Zap, RefreshCw, BookOpen, ChevronLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Provider = "cloudflare" | "metered" | "expressturn";

interface TurnCache {
  iceServers: RTCIceServer[];
  provider: Provider | null;
  ts: number;
}

let turnCache: TurnCache | null = null;
const CACHE_TTL = 50 * 60 * 1000;

async function fetchIceServers(settings: Record<string, string>): Promise<RTCIceServer[]> {
  const provider = settings["turn_provider"] as Provider | undefined;
  const stun: RTCIceServer[] = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];

  if (!provider) return stun;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    if (provider === "cloudflare") {
      const appId = settings["cf_app_id"];
      const appSecret = settings["cf_app_secret"];
      if (!appId || !appSecret) return stun;
      const res = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${appId}/credentials/generate`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${appSecret}`, "Content-Type": "application/json" },
          body: JSON.stringify({ ttl: 86400 }),
          signal: controller.signal,
        }
      );
      if (!res.ok) return stun;
      const data = await res.json();
      const servers = data.iceServers ?? data.ice_servers ?? [];
      return [...stun, ...(Array.isArray(servers) ? servers : [servers])];
    }

    if (provider === "metered") {
      const appName = settings["metered_app_name"];
      const apiKey = settings["metered_api_key"];
      if (!appName || !apiKey) return stun;
      for (const domain of [`${appName}.metered.live`, `${appName}.metered.ca`]) {
        try {
          const res = await fetch(
            `https://${domain}/api/v1/turn/credentials?apiKey=${apiKey}`,
            { signal: controller.signal }
          );
          if (res.ok) {
            const data = await res.json();
            return [...stun, ...(Array.isArray(data) ? data : [])];
          }
        } catch { /* try next domain */ }
      }
      return stun;
    }

    if (provider === "expressturn") {
      const apiId = settings["et_api_id"];
      const apiToken = settings["et_api_token"];
      if (!apiId || !apiToken) return stun;
      const res = await fetch("https://www.expressturn.com/api/v1/turn", {
        method: "POST",
        headers: {
          Authorization: `apikey ${apiId}:${apiToken}`,
          "Content-Type": "application/json",
        },
        signal: controller.signal,
      });
      if (!res.ok) return stun;
      const data = await res.json();
      const server: RTCIceServer = {
        urls: Array.isArray(data.uris) ? data.uris : [],
        username: data.username,
        credential: data.password,
      };
      return [...stun, server];
    }
  } catch {
    return stun;
  } finally {
    clearTimeout(timeout);
  }

  return stun;
}

export function useTurnServers(): {
  iceServers: RTCIceServer[];
  loading: boolean;
  error: string | null;
  provider: Provider | null;
} {
  const [iceServers, setIceServers] = useState<RTCIceServer[]>([
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [provider, setProvider] = useState<Provider | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;

    const load = async () => {
      if (turnCache && Date.now() - turnCache.ts < CACHE_TTL) {
        if (!cancelled) {
          setIceServers(turnCache.iceServers);
          setProvider(turnCache.provider);
          setLoading(false);
        }
        return;
      }
      try {
        const { data } = await supabase.from("app_settings").select("key,value");
        const settings: Record<string, string> = {};
        (data ?? []).forEach((r: { key: string; value: string }) => { settings[r.key] = r.value; });
        const prov = (settings["turn_provider"] as Provider) ?? null;
        const servers = await fetchIceServers(settings);
        if (!cancelled) {
          turnCache = { iceServers: servers, provider: prov, ts: Date.now() };
          setIceServers(servers);
          setProvider(prov);
          setLoading(false);
        }
      } catch (e: unknown) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "TURN fetch failed");
          setLoading(false);
        }
      }
    };

    load();
    return () => { cancelled = true; mounted.current = false; };
  }, []);

  return { iceServers, loading, error, provider };
}

export function invalidateTurnCache() {
  turnCache = null;
}

const FREE_LIMITS: Record<Provider, string> = {
  cloudflare: "1,000 GB-min/month free",
  metered: "50 GB/month free (~70 hrs)",
  expressturn: "1 GB/month free",
};

const PROVIDER_LABELS: Record<Provider, string> = {
  cloudflare: "Cloudflare",
  metered: "Metered",
  expressturn: "ExpressTURN",
};

const PROVIDER_URLS: Record<Provider, string> = {
  cloudflare: "https://dash.cloudflare.com",
  metered: "https://metered.ca",
  expressturn: "https://www.expressturn.com",
};

interface PasswordInputProps {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}
function PasswordInput({ value, onChange, placeholder }: PasswordInputProps) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        type={show ? "text" : "password"}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="bg-black/30 border border-white/10 focus:border-purple-500/50 rounded-lg px-3 py-2 text-xs text-white w-full outline-none pr-8"
      />
      <button type="button" onClick={() => setShow(s => !s)}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60 transition-colors">
        {show ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
}

const GUIDE: Record<Provider, { title: string; steps: string[]; note: string }> = {
  cloudflare: {
    title: "Cloudflare Calls (TURN)",
    steps: [
      "Go to dash.cloudflare.com and sign in (free account works).",
      "In the left sidebar find Calls under \"Products\". If not visible, search it in the top bar.",
      "Click Create Application, give it any name (e.g. Nico Chat), then click Create.",
      "On the application page, copy the App ID — paste it into the App ID field.",
      "Below the App ID you will see an App Secret (long token). Copy it — paste into App Secret.",
      "Click Save Credentials, then click Cloudflare in the provider selector to activate it.",
    ],
    note: "Free tier: 1,000 GB-minutes/month. No credit card needed.",
  },
  metered: {
    title: "Metered TURN Server",
    steps: [
      "Go to metered.ca and create a free account.",
      "After login, click TURN Server in the left sidebar.",
      "Your App Name is the part before .metered.ca in your dashboard URL (e.g. \"myapp\" from myapp.metered.ca).",
      "In the sidebar click API Keys — copy the key shown there.",
      "Paste App Name and API Key into the Metered fields, then click Save Credentials.",
      "Click Metered in the provider selector to activate it.",
    ],
    note: "Free tier: 50 GB/month (approx 70 hours at 480p). No credit card needed.",
  },
  expressturn: {
    title: "ExpressTURN Server",
    steps: [
      "Go to expressturn.com and create a free account.",
      "After login, open your Dashboard.",
      "Under API Keys, click Create API Key and give it a name (e.g. Nico Chat).",
      "Copy the API ID and the API Token shown — these are your credentials.",
      "Paste them into the ExpressTURN fields below, then click Save Credentials.",
      "Click ExpressTURN in the provider selector to activate it.",
    ],
    note: "Free tier: 1 GB/month relay bandwidth. No credit card needed.",
  },
};

// Ordered list: Metered → ExpressTURN → Cloudflare
const PROVIDERS: Provider[] = ["metered", "expressturn", "cloudflare"];

interface TurnProviderAdminProps {
  adminName: string;
  open: boolean;
  onClose: () => void;
}

export default function TurnProviderAdmin({ adminName, open, onClose }: TurnProviderAdminProps) {
  const [page, setPage] = useState<"settings" | "guide">("settings");
  const [guideTab, setGuideTab] = useState<Provider>("metered");

  const [activeProvider, setActiveProvider] = useState<Provider | null>(null);
  const [tab, setTab] = useState<Provider>("metered");

  const [meteredApp, setMeteredApp] = useState("");
  const [meteredKey, setMeteredKey] = useState("");
  const [cfAppId, setCfAppId] = useState("");
  const [cfSecret, setCfSecret] = useState("");
  const [etApiId, setEtApiId] = useState("");
  const [etApiToken, setEtApiToken] = useState("");

  const [configured, setConfigured] = useState<Record<Provider, boolean>>({
    cloudflare: false,
    metered: false,
    expressturn: false,
  });

  const [saved, setSaved] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testing, setTesting] = useState(false);

  const [pos, setPos] = useState({ x: 0, y: 0 });
  const dragging = useRef(false);
  const dragOrigin = useRef({ mx: 0, my: 0, px: 0, py: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const [shouldRender, setShouldRender] = useState(false);
  const [visible, setVisible] = useState(false);
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (open) {
      if (closeTimeoutRef.current) { clearTimeout(closeTimeoutRef.current); closeTimeoutRef.current = null; }
      setShouldRender(true);
      const t = setTimeout(() => setVisible(true), 10);
      return () => clearTimeout(t);
    } else {
      setVisible(false);
      closeTimeoutRef.current = setTimeout(() => setShouldRender(false), 200);
      return () => { if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current); };
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setPos({ x: 0, y: 0 });
    setPage("settings");
    setTestResult(null);
    supabase.from("app_settings").select("key,value").then(({ data }) => {
      const s: Record<string, string> = {};
      (data ?? []).forEach((r: { key: string; value: string }) => { s[r.key] = r.value; });
      if (s["turn_provider"]) setActiveProvider(s["turn_provider"] as Provider);
      if (s["metered_app_name"]) setMeteredApp(s["metered_app_name"]);
      if (s["metered_api_key"]) setMeteredKey(s["metered_api_key"]);
      if (s["cf_app_id"]) setCfAppId(s["cf_app_id"]);
      if (s["cf_app_secret"]) setCfSecret(s["cf_app_secret"]);
      if (s["et_api_id"]) setEtApiId(s["et_api_id"]);
      if (s["et_api_token"]) setEtApiToken(s["et_api_token"]);
      setConfigured({
        cloudflare: !!(s["cf_app_id"] && s["cf_app_secret"]),
        metered: !!(s["metered_app_name"] && s["metered_api_key"]),
        expressturn: !!(s["et_api_id"] && s["et_api_token"]),
      });
    });
  }, [open]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragging.current) return;
      setPos({
        x: dragOrigin.current.px + e.clientX - dragOrigin.current.mx,
        y: dragOrigin.current.py + e.clientY - dragOrigin.current.my,
      });
    };
    const onUp = () => { dragging.current = false; setIsDragging(false); };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
  }, []);

  useEffect(() => {
    const onMove = (e: TouchEvent) => {
      if (!dragging.current) return;
      const t = e.touches[0];
      setPos({
        x: dragOrigin.current.px + t.clientX - dragOrigin.current.mx,
        y: dragOrigin.current.py + t.clientY - dragOrigin.current.my,
      });
    };
    const onUp = () => { dragging.current = false; setIsDragging(false); };
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onUp);
    return () => { window.removeEventListener("touchmove", onMove); window.removeEventListener("touchend", onUp); };
  }, []);

  const startDrag = (clientX: number, clientY: number) => {
    dragging.current = true;
    setIsDragging(true);
    dragOrigin.current = { mx: clientX, my: clientY, px: pos.x, py: pos.y };
  };

  const selectProvider = async (p: Provider) => {
    setActiveProvider(p);
    await supabase.from("app_settings").upsert(
      { key: "turn_provider", value: p, updated_by: adminName },
      { onConflict: "key" }
    );
    invalidateTurnCache();
  };

  const saveCredentials = async () => {
    const upserts: { key: string; value: string; updated_by: string }[] = [];
    if (tab === "cloudflare") {
      upserts.push(
        { key: "cf_app_id", value: cfAppId, updated_by: adminName },
        { key: "cf_app_secret", value: cfSecret, updated_by: adminName }
      );
    } else if (tab === "metered") {
      upserts.push(
        { key: "metered_app_name", value: meteredApp, updated_by: adminName },
        { key: "metered_api_key", value: meteredKey, updated_by: adminName }
      );
    } else if (tab === "expressturn") {
      upserts.push(
        { key: "et_api_id", value: etApiId, updated_by: adminName },
        { key: "et_api_token", value: etApiToken, updated_by: adminName }
      );
    }
    for (const row of upserts) {
      await supabase.from("app_settings").upsert(row, { onConflict: "key" });
    }
    invalidateTurnCache();
    setConfigured(c => ({
      ...c,
      [tab]: tab === "cloudflare"
        ? !!(cfAppId && cfSecret)
        : tab === "metered"
          ? !!(meteredApp && meteredKey)
          : !!(etApiId && etApiToken),
    }));
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const testConnection = async () => {
    setTesting(true);
    setTestResult(null);
    const s: Record<string, string> = { turn_provider: tab };
    if (tab === "metered") {
      s["metered_app_name"] = meteredApp;
      s["metered_api_key"] = meteredKey;
    } else if (tab === "cloudflare") {
      s["cf_app_id"] = cfAppId;
      s["cf_app_secret"] = cfSecret;
    } else if (tab === "expressturn") {
      s["et_api_id"] = etApiId;
      s["et_api_token"] = etApiToken;
    }
    let servers: RTCIceServer[];
    try { servers = await fetchIceServers(s); }
    catch { servers = [{ urls: "stun:stun.l.google.com:19302" }]; }
    try {
      const pc = new RTCPeerConnection({ iceServers: servers });
      pc.createDataChannel("test");
      let found = false;
      await new Promise<void>((resolve) => {
        const timeout = setTimeout(() => resolve(), 6000);
        pc.onicecandidate = (e) => {
          if (!e.candidate) { clearTimeout(timeout); resolve(); return; }
          if (e.candidate.type === "relay") { found = true; clearTimeout(timeout); resolve(); }
        };
        pc.createOffer().then(o => pc.setLocalDescription(o)).catch(() => { clearTimeout(timeout); resolve(); });
      });
      pc.close();
      setTestResult(found
        ? { ok: true, msg: "Relay candidate found — TURN is working!" }
        : { ok: false, msg: "No relay candidate — provider blocked or wrong credentials" }
      );
    } catch {
      setTestResult({ ok: false, msg: "RTCPeerConnection test failed" });
    }
    setTesting(false);
  };

  if (!shouldRender) return null;

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 pointer-events-none">
      <div
        className="absolute inset-0 pointer-events-auto"
        onClick={onClose}
      />

      <div
        className={`relative w-full max-w-sm rounded-2xl border border-white/10 shadow-2xl overflow-hidden pointer-events-auto select-none ${isDragging ? "" : "transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)]"}`}
        style={{
          background: "rgba(16, 10, 28, 0.96)",
          transform: `translate(${pos.x}px, ${pos.y}px) scale(${visible ? 1 : 0.92})`,
          opacity: visible ? 1 : 0,
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Drag Handle / Header */}
        <div
          className="flex items-center justify-between px-5 py-3.5 border-b border-white/8 cursor-grab active:cursor-grabbing touch-none"
          onMouseDown={e => startDrag(e.clientX, e.clientY)}
          onTouchStart={e => { const t = e.touches[0]; startDrag(t.clientX, t.clientY); }}
        >
          <div className="flex items-center gap-2">
            {page === "guide" ? (
              <button
                onClick={e => { e.stopPropagation(); setPage("settings"); }}
                onMouseDown={e => e.stopPropagation()}
                className="p-1 -ml-1 rounded-md text-white/40 hover:text-white hover:bg-white/10 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            ) : (
              <Zap className="w-4 h-4 text-purple-400" />
            )}
            <span className="text-sm font-semibold text-white">
              {page === "guide" ? "Setup Guide" : "Call Settings"}
            </span>
          </div>
          <div className="flex items-center gap-1">
            {page === "settings" && (
              <button
                onClick={e => { e.stopPropagation(); setPage("guide"); }}
                onMouseDown={e => e.stopPropagation()}
                className="p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors"
                title="Setup guide"
              >
                <BookOpen className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={e => { e.stopPropagation(); onClose(); }}
              onMouseDown={e => e.stopPropagation()}
              className="p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Settings Page */}
        {page === "settings" && (
          <div className="px-5 py-4 space-y-4 max-h-[80vh] overflow-y-auto select-text">

            {/* Active status */}
            <div className="flex items-center justify-between bg-white/5 rounded-xl px-3 py-2.5 border border-white/6">
              <span className="text-[11px] text-white/40 font-medium uppercase tracking-widest">Active</span>
              {activeProvider ? (
                <span className="text-xs text-green-400 font-semibold">
                  {PROVIDER_LABELS[activeProvider]}
                  <span className="text-white/30 font-normal ml-1.5">· {FREE_LIMITS[activeProvider]}</span>
                </span>
              ) : (
                <span className="text-xs text-red-400 font-medium">Not configured</span>
              )}
            </div>

            {/* Provider selector — 3 columns */}
            <div>
              <p className="text-[10px] font-bold text-white/30 uppercase tracking-widest mb-2 px-0.5">Select Provider</p>
              <div className="grid grid-cols-3 gap-1.5">
                {PROVIDERS.map(p => (
                  <button
                    key={p}
                    onClick={() => selectProvider(p)}
                    className={`flex flex-col items-center gap-1.5 px-2 py-3 rounded-xl text-[11px] font-medium transition-all border ${
                      activeProvider === p
                        ? "bg-purple-600/70 border-purple-500/60 text-white shadow-lg shadow-purple-900/40"
                        : "bg-white/5 border-white/8 text-white/50 hover:bg-white/10 hover:text-white/80"
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${configured[p] ? "bg-green-400" : "bg-white/20"}`} />
                    {PROVIDER_LABELS[p]}
                  </button>
                ))}
              </div>
            </div>

            {/* Credentials */}
            <div>
              <div className="flex items-center justify-between mb-2 px-0.5">
                <p className="text-[10px] font-bold text-white/30 uppercase tracking-widest">Credentials</p>
                <button
                  onClick={() => { setPage("guide"); setGuideTab(tab); }}
                  className="text-[10px] text-purple-400/70 hover:text-purple-400 flex items-center gap-1 transition-colors"
                >
                  <BookOpen className="w-3 h-3" /> How to get keys
                </button>
              </div>

              {/* Tab bar — 3 tabs */}
              <div className="flex gap-1 mb-3 bg-white/5 rounded-xl p-1">
                {PROVIDERS.map(p => (
                  <button key={p} onClick={() => setTab(p)}
                    className={`flex-1 py-1.5 rounded-lg text-[10px] font-medium transition-all ${
                      tab === p ? "bg-white/15 text-white shadow-sm" : "text-white/35 hover:text-white/60"
                    }`}
                  >
                    {PROVIDER_LABELS[p].replace("Cloudflare", "CF")}
                  </button>
                ))}
              </div>

              <div className="space-y-3">
                {tab === "cloudflare" && (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-white/40 uppercase tracking-wider px-0.5">App ID</label>
                      <input value={cfAppId} onChange={e => setCfAppId(e.target.value)}
                        placeholder="e.g. a1b2c3d4e5f6..."
                        className="bg-black/30 border border-white/10 focus:border-purple-500/50 rounded-lg px-3 py-2 text-xs text-white w-full outline-none" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-white/40 uppercase tracking-wider px-0.5">App Secret</label>
                      <PasswordInput value={cfSecret} onChange={setCfSecret} placeholder="your app secret token" />
                    </div>
                    <p className="text-[10px] text-white/20 px-0.5">dash.cloudflare.com → Calls → Your App</p>
                  </>
                )}
                {tab === "metered" && (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-white/40 uppercase tracking-wider px-0.5">App Name</label>
                      <input value={meteredApp} onChange={e => setMeteredApp(e.target.value)}
                        placeholder="myapp (from myapp.metered.ca)"
                        className="bg-black/30 border border-white/10 focus:border-purple-500/50 rounded-lg px-3 py-2 text-xs text-white w-full outline-none" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-white/40 uppercase tracking-wider px-0.5">API Key</label>
                      <PasswordInput value={meteredKey} onChange={setMeteredKey} placeholder="your API key" />
                    </div>
                    <p className="text-[10px] text-white/20 px-0.5">metered.ca → Dashboard → TURN Server → API Keys</p>
                  </>
                )}
                {tab === "expressturn" && (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-white/40 uppercase tracking-wider px-0.5">API ID</label>
                      <input value={etApiId} onChange={e => setEtApiId(e.target.value)}
                        placeholder="your ExpressTURN API ID"
                        className="bg-black/30 border border-white/10 focus:border-purple-500/50 rounded-lg px-3 py-2 text-xs text-white w-full outline-none" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-white/40 uppercase tracking-wider px-0.5">API Token</label>
                      <PasswordInput value={etApiToken} onChange={setEtApiToken} placeholder="your API token" />
                    </div>
                    <p className="text-[10px] text-white/20 px-0.5">expressturn.com → Dashboard → API Keys</p>
                  </>
                )}
              </div>
            </div>

            {/* Save */}
            <button onClick={saveCredentials}
              className={`w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all border ${
                saved
                  ? "bg-green-600/25 border-green-500/40 text-green-300"
                  : "bg-purple-600/25 border-purple-500/35 text-purple-300 hover:bg-purple-600/40"
              }`}
            >
              {saved ? <><Check className="w-3.5 h-3.5" /> Saved</> : <><Shield className="w-3.5 h-3.5" /> Save Credentials</>}
            </button>

            {/* Test */}
            <button onClick={testConnection} disabled={testing}
              className="w-full flex items-center justify-center gap-2 px-3 py-2.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-xs text-white/60 font-medium transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testing ? "animate-spin" : ""}`} />
              {testing ? "Testing…" : "Test Connection"}
            </button>

            {testResult && (
              <div className={`flex items-start gap-2 px-3 py-2.5 rounded-xl text-xs border ${
                testResult.ok
                  ? "bg-green-500/10 border-green-500/25 text-green-400"
                  : "bg-red-500/10 border-red-500/25 text-red-400"
              }`}>
                {testResult.ok ? <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" /> : <X className="w-3.5 h-3.5 mt-0.5 shrink-0" />}
                <span>{testResult.msg}</span>
              </div>
            )}
          </div>
        )}

        {/* Guide Page */}
        {page === "guide" && (
          <div className="px-5 py-4 max-h-[80vh] overflow-y-auto select-text">
            <div className="flex gap-1 mb-4 bg-white/5 rounded-xl p-1">
              {PROVIDERS.map(p => (
                <button key={p} onClick={() => setGuideTab(p)}
                  className={`flex-1 py-1.5 rounded-lg text-[10px] font-medium transition-all ${
                    guideTab === p ? "bg-white/15 text-white shadow-sm" : "text-white/35 hover:text-white/60"
                  }`}
                >
                  {PROVIDER_LABELS[p].replace("Cloudflare", "CF")}
                </button>
              ))}
            </div>

            <p className="text-sm font-semibold text-white mb-3">{GUIDE[guideTab].title}</p>
            <ol className="space-y-2.5">
              {GUIDE[guideTab].steps.map((step, i) => (
                <li key={i} className="flex gap-3">
                  <span className="shrink-0 w-5 h-5 rounded-full bg-purple-600/40 text-purple-300 text-[10px] font-bold flex items-center justify-center mt-0.5">
                    {i + 1}
                  </span>
                  <span className="text-xs text-white/70 leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>

            <div className="mt-4 px-3 py-2.5 bg-white/5 rounded-xl border border-white/8">
              <p className="text-[10px] text-white/40 leading-relaxed">{GUIDE[guideTab].note}</p>
            </div>

            <a
              href={PROVIDER_URLS[guideTab]}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 flex items-center justify-center gap-1.5 w-full px-3 py-2.5 bg-purple-600/20 hover:bg-purple-600/35 border border-purple-500/30 rounded-xl text-xs text-purple-300 font-medium transition-all"
            >
              Open {PROVIDER_LABELS[guideTab]} Dashboard
            </a>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
