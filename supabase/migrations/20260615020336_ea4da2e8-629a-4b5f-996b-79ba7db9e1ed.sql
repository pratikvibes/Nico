CREATE OR REPLACE FUNCTION public.increment_login(p_user_name text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.login_history (user_name, login_count, last_login_at, updated_at)
  VALUES (p_user_name, 1, now(), now())
  ON CONFLICT (user_name) DO UPDATE
    SET login_count = public.login_history.login_count + 1,
        last_login_at = now(),
        updated_at = now();
END;
$$;

GRANT EXECUTE ON FUNCTION public.increment_login(text) TO authenticated, anon, service_role;