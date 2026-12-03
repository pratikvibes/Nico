
-- ============== Login tracking ==============
CREATE TABLE IF NOT EXISTS public.login_history (
  user_name TEXT PRIMARY KEY,
  login_count INTEGER NOT NULL DEFAULT 0,
  last_login_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.login_history TO authenticated;
GRANT ALL ON public.login_history TO service_role;

ALTER TABLE public.login_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone authenticated can read login history"
  ON public.login_history FOR SELECT TO authenticated USING (true);

CREATE POLICY "Users can upsert their own login row"
  ON public.login_history FOR INSERT TO authenticated
  WITH CHECK (user_name = public.current_display_name());

CREATE POLICY "Users can update their own login row"
  ON public.login_history FOR UPDATE TO authenticated
  USING (user_name = public.current_display_name())
  WITH CHECK (user_name = public.current_display_name());

-- ============== TG notify trigger via pg_net ==============
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.notify_tg_on_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  fn_url TEXT := 'https://qulmpyhvqficbvnpkpjz.supabase.co/functions/v1/tg-notify';
  anon_key TEXT := 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF1bG1weWh2cWZpY2J2bnBrcGp6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIwMDQ5MTgsImV4cCI6MjA4NzU4MDkxOH0.wdnwk0RalbjB9EG4iilhe2fbSFjCh9lBj4CCNntYIKI';
BEGIN
  PERFORM net.http_post(
    url := fn_url,
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || anon_key
    ),
    body := jsonb_build_object(
      'message_id', NEW.id,
      'sender_id', NEW.sender_id,
      'content', NEW.content,
      'file_type', NEW.file_type,
      'image_url', NEW.image_url
    )
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW; -- never block the insert
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_tg_on_message ON public.messages;
CREATE TRIGGER trg_notify_tg_on_message
AFTER INSERT ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.notify_tg_on_message();
