import { useState, useEffect, useRef } from "react";

interface GatewayPageProps {
  onAccess: () => void;
}

// ─── Decoy Error Page ─────────────────────────────────────────────────────────
const DecoyErrorPage = () => {
  const [dots, setDots] = useState(".");

  useEffect(() => {
    const i = setInterval(() => setDots((d) => (d.length >= 3 ? "." : d + ".")), 600);
    return () => clearInterval(i);
  }, []);

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center p-6"
      style={{ background: "#0a0a0a", fontFamily: "monospace" }}
    >
      {/* Fake browser-style error */}
      <div className="w-full max-w-lg text-center">
        <div className="mb-8">
          <div
            className="text-8xl mb-4 select-none"
            style={{ filter: "grayscale(1) opacity(0.4)" }}
          >
            ⚠️
          </div>
          <h1
            className="text-2xl font-bold mb-2"
            style={{ color: "#e0e0e0", letterSpacing: "-0.02em" }}
          >
            ERR_CONNECTION_REFUSED
          </h1>
          <p className="text-sm mb-1" style={{ color: "#666" }}>
            This site can't be reached
          </p>
          <p className="text-xs" style={{ color: "#444" }}>
            nico.local refused to connect.
          </p>
        </div>

        {/* Fake loading indicator */}
        <div
          className="rounded-xl p-4 mb-6 text-left"
          style={{
            background: "#111",
            border: "1px solid #222",
          }}
        >
          <p className="text-xs mb-3" style={{ color: "#555" }}>
            Diagnostic report{dots}
          </p>
          {[
            { label: "DNS_PROBE", status: "PASS", ok: true },
            { label: "TCP_CONNECT", status: "FAIL", ok: false },
            { label: "TLS_HANDSHAKE", status: "TIMEOUT", ok: false },
            { label: "SERVER_RESPONSE", status: "503", ok: false },
          ].map((item) => (
            <div key={item.label} className="flex items-center justify-between py-1">
              <span className="text-xs" style={{ color: "#444", fontFamily: "monospace" }}>
                {item.label}
              </span>
              <span
                className="text-xs font-bold"
                style={{ color: item.ok ? "#2d7a2d" : "#7a2d2d", fontFamily: "monospace" }}
              >
                {item.status}
              </span>
            </div>
          ))}
        </div>

        <button
          onClick={() => window.location.reload()}
          className="px-6 py-2.5 rounded-lg text-sm font-medium transition-colors mr-3"
          style={{ background: "#1a1a1a", color: "#666", border: "1px solid #333" }}
        >
          Try Again
        </button>
        <button
          className="px-6 py-2.5 rounded-lg text-sm font-medium"
          style={{ background: "#1a1a1a", color: "#666", border: "1px solid #333" }}
        >
          Details
        </button>

        <p className="mt-8 text-xs" style={{ color: "#2a2a2a" }}>
          Error Code: 0x80070005 • Connection ID: {Math.random().toString(36).slice(2, 10).toUpperCase()}
        </p>
      </div>
    </div>
  );
};

// ─── Gateway Page ─────────────────────────────────────────────────────────────
const GatewayPage = ({ onAccess }: GatewayPageProps) => {
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [shake, setShake] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [timeLeft, setTimeLeft] = useState(0);
  const [showDecoy, setShowDecoy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Update clock every second
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setCurrentTime(now);
      setTimeLeft(60 - now.getSeconds());
    };
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, []);

  // Generate the time-based password
  // Format: HHMM in 24h — e.g. 04:56 → 0456, 16:30 → 1630
  const getTimePassword = (date: Date): string => {
    const h = String(date.getHours()).padStart(2, "0");
    const m = String(date.getMinutes()).padStart(2, "0");
    return h + m;
  };

  const timePassword = getTimePassword(currentTime);
  const DECOY_PASSWORD = "2026";

  const handleSubmit = () => {
    const trimmed = input.trim();
    if (!trimmed) return;

    if (trimmed === DECOY_PASSWORD) {
      // Show fake error page
      setShowDecoy(true);
      return;
    }

    if (trimmed === timePassword) {
      onAccess();
      return;
    }

    // Wrong password
    setError("Access denied.");
    setShake(true);
    setInput("");
    setTimeout(() => setShake(false), 600);
    setTimeout(() => setError(""), 3000);
  };

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleSubmit();
  };

  if (showDecoy) return <DecoyErrorPage />;

  // Format display time
  const displayH = String(currentTime.getHours()).padStart(2, "0");
  const displayM = String(currentTime.getMinutes()).padStart(2, "0");
  const displayS = String(currentTime.getSeconds()).padStart(2, "0");

  return (
    <div
      className="min-h-screen flex items-center justify-center relative overflow-hidden"
      style={{ background: "hsl(0,0%,4%)" }}
    >
      {/* Animated background grid */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `
            linear-gradient(rgba(120,40,200,0.06) 1px, transparent 1px),
            linear-gradient(90deg, rgba(120,40,200,0.06) 1px, transparent 1px)
          `,
          backgroundSize: "40px 40px",
        }}
      />

      {/* Purple glow */}
      <div
        className="absolute pointer-events-none"
        style={{
          width: 600,
          height: 600,
          borderRadius: "50%",
          background: "radial-gradient(circle, hsl(270,85%,25%,0.2) 0%, transparent 70%)",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
        }}
      />

      <div
        className="relative z-10 flex flex-col items-center text-center px-4"
        style={{ width: "100%", maxWidth: 400 }}
      >
        {/* Nico cat logo (mark only — gateway stays wordless on purpose) */}
        <img
          src="/nico-logo.svg"
          alt="Nico"
          className="mb-8 w-16 h-16 select-none"
          style={{ filter: "drop-shadow(0 8px 24px rgba(140,60,230,0.35))" }}
          draggable={false}
        />

        {/* Hint */}
        <p
          className="mb-6 text-xs"
          style={{ color: "hsl(265,10%,38%)", letterSpacing: "0.05em" }}
        >
          Enter access code to continue
        </p>

        {/* Input */}
        <div
          className={`w-full mb-3 transition-all ${shake ? "animate-shake" : ""}`}
          style={{ position: "relative" }}
        >
          <input
            ref={inputRef}
            type="password"
            value={input}
            onChange={(e) => { setInput(e.target.value); setError(""); }}
            onKeyDown={handleKey}
            placeholder="••••"
            maxLength={6}
            autoFocus
            className="w-full text-center text-xl tracking-[0.5em] outline-none rounded-2xl py-4"
            style={{
              background: "rgba(255,255,255,0.04)",
              border: error
                ? "1px solid hsl(0,72%,50%,0.6)"
                : "1px solid rgba(255,255,255,0.08)",
              backdropFilter: "blur(12px)",
              color: "white",
              fontFamily: "monospace",
              transition: "border-color 0.2s",
            }}
          />
        </div>

        {/* Error */}
        <div style={{ height: 20, marginBottom: 16 }}>
          {error && (
            <p
              className="text-xs animate-message-in"
              style={{ color: "hsl(0,72%,60%)" }}
            >
              {error}
            </p>
          )}
        </div>

        {/* Submit */}
        <button
          onClick={handleSubmit}
          disabled={!input.trim()}
          className="w-full py-3 rounded-2xl font-semibold text-sm transition-all disabled:opacity-30 disabled:cursor-not-allowed"
          style={{
            fontFamily: "'Syne', sans-serif",
            background: "linear-gradient(135deg, hsl(270,85%,50%) 0%, hsl(280,90%,55%) 100%)",
            color: "white",
            boxShadow: input.trim() ? "0 4px 24px hsl(270,85%,50%,0.3)" : "none",
            letterSpacing: "0.04em",
          }}
        >
          Enter
        </button>

        <p
          className="mt-6 text-xs"
          style={{ color: "hsl(265,10%,28%)" }}
        >
          Nico · Private
        </p>
      </div>

      {/* Shake animation */}
      <style>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          15% { transform: translateX(-8px); }
          30% { transform: translateX(8px); }
          45% { transform: translateX(-6px); }
          60% { transform: translateX(6px); }
          75% { transform: translateX(-3px); }
          90% { transform: translateX(3px); }
        }
        .animate-shake { animation: shake 0.5s ease-out; }
      `}</style>
    </div>
  );
};

export default GatewayPage;
