import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import LoginPage from "@/components/LoginPage";
import ChatBox from "@/components/ChatBox";
import BannedPage from "@/components/BannedPage";
import type { User } from "@supabase/supabase-js";

const Index = () => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isBanned, setIsBanned] = useState(false);
  const [banInfo, setBanInfo] = useState<{ reason?: string; banned_by?: string }>({});

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setLoading(false);
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const getDisplayName = useCallback((u: User | null) => {
    if (!u?.email) return "User";
    return u.email.split("@")[0].charAt(0).toUpperCase() + u.email.split("@")[0].slice(1);
  }, []);

  // Check ban status + record login
  useEffect(() => {
    if (!user) return;

    const checkBanStatus = async () => {
      const displayName = getDisplayName(user);

      const { data: banData } = await (supabase as any)
        .from("banned_users")
        .select("*")
        .eq("banned_user", displayName)
        .eq("is_banned", true)
        .maybeSingle();

      if (banData) {
        setIsBanned(true);
        setBanInfo({
          reason: banData.reason || "No reason provided",
          banned_by: banData.banned_by,
        });
      } else {
        setIsBanned(false);
      }
    };

    checkBanStatus();
  }, [user, getDisplayName]);


  // Realtime ban subscription — eject user immediately if banned/kicked
  useEffect(() => {
    if (!user) return;
    const displayName = getDisplayName(user);

    const channel = supabase.channel("index-ban-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "banned_users" }, (payload) => {
        const row = payload.new as { banned_user?: string; is_banned?: boolean; reason?: string; banned_by?: string } | undefined;
        if (row && row.banned_user === displayName) {
          if (row.is_banned) {
            setIsBanned(true);
            setBanInfo({ reason: row.reason || "No reason provided", banned_by: row.banned_by });
          } else {
            setIsBanned(false);
            setBanInfo({});
          }
        }
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user, getDisplayName]);

  const handleLogout = async () => {
    Object.keys(sessionStorage)
      .filter(k => k.startsWith("login_recorded_"))
      .forEach(k => sessionStorage.removeItem(k));
    await supabase.auth.signOut();
    setUser(null);
    setIsBanned(false);
  };

  const handleBanned = useCallback((info: { reason?: string; banned_by?: string }) => {
    setIsBanned(true);
    setBanInfo(info);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <LoginPage onLogin={() => {}} />;
  }

  const displayName = getDisplayName(user);

  if (isBanned) {
    return (
      <BannedPage
        userDisplayName={displayName}
        reason={banInfo.reason}
        bannedBy={banInfo.banned_by}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <ChatBox
      userId={user.id}
      userDisplayName={displayName}
      onLogout={handleLogout}
      onBanned={handleBanned}
    />
  );
};

export default Index;
