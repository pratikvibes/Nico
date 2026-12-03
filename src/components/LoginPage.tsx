import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Lock, Eye, EyeOff } from "lucide-react";
import GatewayPage from "@/components/GatewayPage";

const USERS = [
  { label: "Bruh", email: "bruh@chat.local", avatar: "https://pratik-insta-api.vercel.app/user2" },
  { label: "Bleh", email: "bleh@chat.local", avatar: "https://pratik-insta-api.vercel.app/user1" },
];

interface LoginPageProps {
  onLogin: () => void;
}

const LoginPage = ({ onLogin }: LoginPageProps) => {
  const [gatewayPassed, setGatewayPassed] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleLogin = async () => {
    if (selected === null || !password.trim()) return;
    setLoading(true);
    setError("");
    const user = USERS[selected];
    const { error: err } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: password,
    });
    if (err) {
      setError("Invalid password");
      setLoading(false);
    } else {
      onLogin();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleLogin();
  };

  // ── Gateway guard ──────────────────────────────────────────────────────────
  if (!gatewayPassed) {
    return <GatewayPage onAccess={() => setGatewayPassed(true)} />;
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 relative">
      <div className="seamless-pattern" />

      {/* Soft purple glow */}
      <div
        className="absolute pointer-events-none"
        style={{
          width: 500,
          height: 500,
          borderRadius: "50%",
          background: "radial-gradient(circle, hsl(270 85% 30% / 0.15) 0%, transparent 70%)",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -55%)",
        }}
      />

      <div className="w-full max-w-sm relative z-10">
        {/* Logo */}
        <div className="text-center mb-8">
          <h1 className="sr-only">Nico</h1>
          <img
            src="/nico-logo-full.svg"
            alt="Nico"
            className="mx-auto mb-4 h-16 w-auto select-none"
            draggable={false}
          />
          <p className="text-muted-foreground text-sm mt-1">Select your account</p>
        </div>

        {/* Profile cards */}
        <div className="flex gap-3 mb-5" role="radiogroup" aria-label="Select user account">
          {USERS.map((user, i) => (
            <button
              key={user.email}
              onClick={() => { setSelected(i); setError(""); }}
              className="flex-1 flex flex-col items-center gap-2 p-4 rounded-2xl transition-all duration-200"
              style={{
                background: selected === i ? "rgba(120, 40, 200, 0.2)" : "rgba(255, 255, 255, 0.04)",
                border: selected === i ? "1px solid rgba(160, 80, 255, 0.5)" : "1px solid rgba(255, 255, 255, 0.08)",
                backdropFilter: "blur(16px)",
                WebkitBackdropFilter: "blur(16px)",
                boxShadow: selected === i ? "0 0 24px rgba(120, 40, 200, 0.2)" : "none",
              }}
              role="radio"
              aria-checked={selected === i}
              aria-label={`Login as ${user.label}`}
            >
              <img
                src={user.avatar}
                alt={user.label}
                className="w-14 h-14 rounded-full"
                style={{
                  background: "rgba(255,255,255,0.05)",
                  border: selected === i ? "2px solid rgba(160,80,255,0.6)" : "2px solid transparent",
                }}
              />
              <span className="font-semibold text-foreground text-sm">{user.label}</span>
            </button>
          ))}
        </div>

        {/* Password input */}
        {selected !== null && (
          <div className="mb-4 animate-message-in">
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError(""); }}
                onKeyDown={handleKeyDown}
                placeholder="Enter your password"
                autoFocus
                className="w-full px-4 py-3 pr-12 rounded-2xl text-foreground placeholder:text-muted-foreground text-sm outline-none transition-colors"
                style={{
                  background: "rgba(255,255,255,0.05)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  backdropFilter: "blur(12px)",
                  WebkitBackdropFilter: "blur(12px)",
                }}
                aria-label="Password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        )}

        {error && (
          <p className="text-destructive text-sm text-center mb-4" role="alert">{error}</p>
        )}

        {/* Login button */}
        <button
          onClick={handleLogin}
          disabled={selected === null || !password.trim() || loading}
          className="w-full py-3 rounded-2xl font-semibold transition-all duration-200 hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          style={{
            background: "linear-gradient(135deg, hsl(270, 85%, 55%) 0%, hsl(280, 90%, 60%) 100%)",
            color: "white",
            boxShadow: "0 4px 20px rgba(120, 40, 200, 0.3)",
          }}
          aria-busy={loading}
        >
          <Lock className="w-4 h-4" />
          {loading ? "Signing in..." : "Login"}
        </button>
      </div>
    </div>
  );
};

export default LoginPage;
