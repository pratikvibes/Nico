CREATE TABLE public.starred_media (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id text NOT NULL,
    type text NOT NULL,
    url text NOT NULL,
    preview_url text NOT NULL,
    title text DEFAULT '' NOT NULL,
    starred_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT starred_media_pkey PRIMARY KEY (id),
    CONSTRAINT starred_media_user_id_url_key UNIQUE (user_id, url),
    CONSTRAINT starred_media_type_check CHECK (type IN ('gif', 'sticker'))
);

ALTER TABLE public.starred_media ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own starred_media"
  ON public.starred_media
  FOR ALL
  TO authenticated
  USING (user_id = (auth.uid())::text)
  WITH CHECK (user_id = (auth.uid())::text);
