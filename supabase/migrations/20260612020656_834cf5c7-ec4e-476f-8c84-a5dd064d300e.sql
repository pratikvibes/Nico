
-- 1. Extend messages with group_id (for grouped media) + is_spoiler (tap to reveal)
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS group_id uuid,
  ADD COLUMN IF NOT EXISTS is_spoiler boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_messages_group_id ON public.messages(group_id);

-- 2. user_read_state — track last read message per user (display name keyed, like other tables)
CREATE TABLE IF NOT EXISTS public.user_read_state (
  user_name text PRIMARY KEY,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_read_state TO authenticated;
GRANT ALL ON public.user_read_state TO service_role;
ALTER TABLE public.user_read_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Auth read all read_state" ON public.user_read_state FOR SELECT TO authenticated USING (true);
CREATE POLICY "Auth upsert own read_state" ON public.user_read_state FOR INSERT TO authenticated WITH CHECK (user_name = public.current_display_name());
CREATE POLICY "Auth update own read_state" ON public.user_read_state FOR UPDATE TO authenticated USING (user_name = public.current_display_name()) WITH CHECK (user_name = public.current_display_name());
ALTER PUBLICATION supabase_realtime ADD TABLE public.user_read_state;

-- 3. user_notify_prefs — per-user TG bot endpoint
CREATE TABLE IF NOT EXISTS public.user_notify_prefs (
  user_name text PRIMARY KEY,
  tg_webhook_url text,
  shared_secret text,
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_notify_prefs TO authenticated;
GRANT ALL ON public.user_notify_prefs TO service_role;
ALTER TABLE public.user_notify_prefs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Auth read own notify_prefs" ON public.user_notify_prefs FOR SELECT TO authenticated USING (user_name = public.current_display_name());
CREATE POLICY "Auth upsert own notify_prefs" ON public.user_notify_prefs FOR INSERT TO authenticated WITH CHECK (user_name = public.current_display_name());
CREATE POLICY "Auth update own notify_prefs" ON public.user_notify_prefs FOR UPDATE TO authenticated USING (user_name = public.current_display_name()) WITH CHECK (user_name = public.current_display_name());
