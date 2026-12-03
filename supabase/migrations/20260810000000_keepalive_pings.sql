-- ============================================================================
-- Nico · Supabase keep-alive ping
-- ----------------------------------------------------------------------------
-- Free-tier Supabase projects pause after ~7 days without activity. A scheduler
-- (Vercel Cron and/or GitHub Actions) calls public.keepalive_ping() once a day.
--
--   * ONE row per UTC day.  A second ping on the same day only bumps `hits`.
--   * Only the newest 10 days are kept. Inserting a new day automatically
--     deletes the oldest rows (trigger below).
--   * Table is locked down: no direct access for anon / authenticated.
--     The ONLY way in is the SECURITY DEFINER function.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.keepalive_pings (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  ping_date   date        NOT NULL DEFAULT ((now() AT TIME ZONE 'UTC')::date),
  source      text        NOT NULL DEFAULT 'unknown',
  hits        integer     NOT NULL DEFAULT 1,
  created_at  timestamptz NOT NULL DEFAULT now(),
  last_hit_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT keepalive_pings_ping_date_key UNIQUE (ping_date)
);

ALTER TABLE public.keepalive_pings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.keepalive_pings FROM anon, authenticated;
-- No policies on purpose: RLS blocks everything except service_role / the function.

-- ── Auto-trim: keep only the 10 newest rows ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.keepalive_trim()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.keepalive_pings
  WHERE id NOT IN (
    SELECT id FROM public.keepalive_pings
    ORDER BY ping_date DESC, created_at DESC
    LIMIT 10
  );
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_keepalive_trim ON public.keepalive_pings;
CREATE TRIGGER trg_keepalive_trim
  AFTER INSERT ON public.keepalive_pings
  FOR EACH STATEMENT EXECUTE FUNCTION public.keepalive_trim();

-- ── The ping point ──────────────────────────────────────────────────────────
-- POST /rest/v1/rpc/keepalive_ping   body: {"p_source":"vercel-cron"}
CREATE OR REPLACE FUNCTION public.keepalive_ping(p_source text DEFAULT 'unknown')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.keepalive_pings;
  total integer;
BEGIN
  INSERT INTO public.keepalive_pings (source)
  VALUES (left(coalesce(nullif(trim(p_source), ''), 'unknown'), 40))
  ON CONFLICT (ping_date) DO UPDATE
    SET hits = public.keepalive_pings.hits + 1,
        last_hit_at = now(),
        source = EXCLUDED.source
  RETURNING * INTO r;

  SELECT count(*) INTO total FROM public.keepalive_pings;

  RETURN jsonb_build_object(
    'ok', true,
    'ping_date', r.ping_date,
    'source', r.source,
    'hits_today', r.hits,
    'rows_kept', total,
    'max_rows', 10,
    'at', r.last_hit_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.keepalive_ping(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.keepalive_ping(text) TO anon, authenticated, service_role;
