-- 1. Anyone-can-delete messages: remove public delete
DROP POLICY IF EXISTS "Anyone can delete messages" ON public.messages;

-- 2. Public bot-impersonation insert: restrict to service_role only
DROP POLICY IF EXISTS "Allow admin bot insert" ON public.messages;
CREATE POLICY "Service role bot insert"
ON public.messages FOR INSERT TO service_role
WITH CHECK (true);

-- 3. Anonymous presence reads
DROP POLICY IF EXISTS "Allow anon read presence" ON public.user_presence;
REVOKE ALL ON public.user_presence FROM anon;

-- 4. tg-notify: send a shared secret header from the trigger
CREATE OR REPLACE FUNCTION public.notify_tg_on_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  fn_url TEXT := 'https://qulmpyhvqficbvnpkpjz.supabase.co/functions/v1/tg-notify';
  notify_secret TEXT := 'fd302586447fb5e966efacea6e8f6476a1350715460f022f';
BEGIN
  PERFORM net.http_post(
    url := fn_url,
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'x-notify-secret', notify_secret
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
  RETURN NEW;
END;
$function$;