import { useState, useEffect } from "react";
import { Instagram, Bell, Save } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { isInstagramUrl } from "./utils";

/** Admin-only: paste an Instagram reel/post URL and post it as a chat message. */
export const InstagramPasteCard = ({ onPost }: { onPost: (url: string) => Promise<void> | void }) => {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);

  const handle = async () => {
    const trimmed = url.trim();
    if (!trimmed) return;
    if (!isInstagramUrl(trimmed)) {
      toast({ title: "Not an Instagram URL", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      await onPost(trimmed);
      setUrl("");
      toast({ title: "Reel posted to chat" });
    } finally { setBusy(false); }
  };

  return (
    <div className="px-3 py-3 space-y-2">
      <div className="flex items-center gap-1.5">
        <Instagram className="w-3 h-3 text-pink-400" />
        <span className="text-[9px] font-extrabold text-pink-400 uppercase tracking-widest">Instagram Reel</span>
      </div>
      <div className="flex gap-1.5">
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Paste reel / post URL"
          className="flex-1 min-w-0 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] text-foreground placeholder:text-foreground/40 outline-none focus:border-pink-400/40"
        />
        <button
          onClick={handle}
          disabled={busy || !url.trim()}
          className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-pink-500/20 hover:bg-pink-500/30 disabled:opacity-40 text-pink-300 border border-pink-500/30 transition-all active:scale-95"
        >Post</button>
      </div>
      <p className="text-[10px] text-foreground/40">Sends the reel into chat. Only you see this control.</p>
    </div>
  );
};

/** Admin-only: configure Telegram webhook for incoming-message forwarding. */
export const TelegramForwardCard = ({ userName }: { userName: string }) => {
  const [enabled, setEnabled] = useState(false);
  const [webhook, setWebhook] = useState("");
  const [secret, setSecret] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("user_notify_prefs" as never)
        .select("*")
        .eq("user_name", userName)
        .maybeSingle();
      if (data) {
        const row = data as { tg_webhook_url?: string; shared_secret?: string; enabled?: boolean };
        setWebhook(row.tg_webhook_url || "");
        setSecret(row.shared_secret || "");
        setEnabled(!!row.enabled);
      }
      setLoaded(true);
    })();
  }, [userName]);

  const save = async () => {
    setSaving(true);
    try {
      const { error } = await supabase
        .from("user_notify_prefs" as never)
        .upsert({ user_name: userName, tg_webhook_url: webhook.trim() || null, shared_secret: secret.trim() || null, enabled, updated_at: new Date().toISOString() } as never, { onConflict: "user_name" });
      if (error) throw error;
      toast({ title: "Telegram forwarding saved" });
    } catch (e) {
      toast({ title: "Save failed", description: e instanceof Error ? e.message : "", variant: "destructive" });
    } finally { setSaving(false); }
  };

  if (!loaded) return null;

  return (
    <div className="px-3 py-3 space-y-2">
      <div className="flex items-center gap-1.5">
        <Bell className="w-3 h-3 text-sky-400" />
        <span className="text-[9px] font-extrabold text-sky-400 uppercase tracking-widest">Telegram Forward</span>
      </div>
      <label className="flex items-center justify-between gap-2 text-[11px] text-foreground/70">
        <span>Enabled</span>
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="accent-sky-400" />
      </label>
      <input
        type="url"
        value={webhook}
        onChange={(e) => setWebhook(e.target.value)}
        placeholder="https://your-bot.onrender.com/notify"
        className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] text-foreground placeholder:text-foreground/40 outline-none focus:border-sky-400/40"
      />
      <input
        type="text"
        value={secret}
        onChange={(e) => setSecret(e.target.value)}
        placeholder="Shared secret (X-Forward-Secret header)"
        className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] text-foreground placeholder:text-foreground/40 outline-none focus:border-sky-400/40"
      />
      <button
        onClick={save}
        disabled={saving}
        className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-bold bg-sky-500/20 hover:bg-sky-500/30 disabled:opacity-40 text-sky-300 border border-sky-500/30 transition-all active:scale-95"
      ><Save className="w-3 h-3" /> Save</button>
      <p className="text-[10px] text-foreground/40 leading-snug">
        When the other user sends you a message, we POST a weather-shaped payload to your bot. Host on Render, ping with UptimeRobot.
      </p>
    </div>
  );
};
