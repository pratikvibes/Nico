CREATE TABLE IF NOT EXISTS public.bot_session (
  key TEXT PRIMARY KEY,
  notified BOOLEAN NOT NULL DEFAULT false,
  last_notified_at TIMESTAMPTZ,
  last_admin_seen_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT ALL ON public.bot_session TO service_role;

ALTER TABLE public.bot_session ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service role only" ON public.bot_session
  FOR ALL TO service_role USING (true) WITH CHECK (true);