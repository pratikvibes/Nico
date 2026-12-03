--
-- PostgreSQL database dump
--

\restrict RpIu9ilbp08tLanpAPSgC1oLm0Lc7SR3gkEL1cDaRtAzo7EU0bYrdFUsZdFlz9m

-- Dumped from database version 17.6
-- Dumped by pg_dump version 17.9

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: current_display_name(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_display_name() RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'auth'
    AS $$
  SELECT CASE
    WHEN (SELECT email FROM auth.users WHERE id = auth.uid()) IS NULL THEN NULL
    ELSE upper(substring(split_part((SELECT email FROM auth.users WHERE id = auth.uid()), '@', 1) FROM 1 FOR 1))
         || substring(split_part((SELECT email FROM auth.users WHERE id = auth.uid()), '@', 1) FROM 2)
  END
$$;


--
-- Name: enforce_message_limit(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_message_limit() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  max_messages INT := 400;
  total_count INT;
  excess INT;
BEGIN
  SELECT COUNT(*) INTO total_count FROM public.messages;
  excess := total_count - max_messages;

  IF excess > 0 THEN
    DELETE FROM public.messages
    WHERE id IN (
      SELECT id FROM public.messages
      ORDER BY created_at ASC
      LIMIT excess
    );
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: is_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS(SELECT 1 FROM public.admin_roles WHERE user_name = public.current_display_name())
$$;


--
-- Name: mark_messages_seen(uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mark_messages_seen(message_ids uuid[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  UPDATE public.messages
  SET seen_at = NOW()
  WHERE id = ANY(message_ids)
    AND seen_at IS NULL;
END;
$$;


--
-- Name: record_game_result(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.record_game_result(p_player text, p_game_type text, p_result text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  INSERT INTO public.game_scores (player_name, game_type, wins, losses, draws)
  VALUES (
    p_player,
    p_game_type,
    CASE WHEN p_result = 'win' THEN 1 ELSE 0 END,
    CASE WHEN p_result = 'loss' THEN 1 ELSE 0 END,
    CASE WHEN p_result = 'draw' THEN 1 ELSE 0 END
  )
  ON CONFLICT (player_name, game_type) DO UPDATE SET
    wins = game_scores.wins + CASE WHEN p_result = 'win' THEN 1 ELSE 0 END,
    losses = game_scores.losses + CASE WHEN p_result = 'loss' THEN 1 ELSE 0 END,
    draws = game_scores.draws + CASE WHEN p_result = 'draw' THEN 1 ELSE 0 END,
    updated_at = now();
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: starred_media; Type: TABLE; Schema: public; Owner: -
--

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


--
-- Name: admin_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_name text NOT NULL,
    granted_by text NOT NULL,
    granted_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: app_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_settings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    key text NOT NULL,
    value text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by text
);


--
-- Name: banned_users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.banned_users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    banned_user text NOT NULL,
    banned_by text NOT NULL,
    is_banned boolean DEFAULT true NOT NULL,
    reason text,
    banned_at timestamp with time zone DEFAULT now() NOT NULL,
    unbanned_at timestamp with time zone
);


--
-- Name: bot_session; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bot_session (
    key text NOT NULL,
    notified boolean DEFAULT false NOT NULL,
    last_notified_at timestamp with time zone,
    last_admin_seen_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: effect_triggers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.effect_triggers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_name text NOT NULL,
    effect_type text NOT NULL,
    trigger_value text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: game_scores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.game_scores (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    player_name text NOT NULL,
    game_type text NOT NULL,
    wins integer DEFAULT 0 NOT NULL,
    losses integer DEFAULT 0 NOT NULL,
    draws integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT game_scores_game_type_check CHECK ((game_type = ANY (ARRAY['rps'::text, 'ttt'::text, 'guess'::text, 'chess'::text, 'ludo'::text])))
);


--
-- Name: game_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.game_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    message_id uuid,
    game_type text NOT NULL,
    created_by text NOT NULL,
    state jsonb DEFAULT '{}'::jsonb NOT NULL,
    status text DEFAULT 'waiting'::text NOT NULL,
    winner text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT game_sessions_game_type_check CHECK ((game_type = ANY (ARRAY['rps'::text, 'ttt'::text, 'guess'::text, 'chess'::text, 'ludo'::text]))),
    CONSTRAINT game_sessions_status_check CHECK ((status = ANY (ARRAY['waiting'::text, 'active'::text, 'finished'::text])))
);


--
-- Name: message_edit_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.message_edit_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    message_id uuid NOT NULL,
    old_content text,
    edited_by text NOT NULL,
    edited_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: message_reactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.message_reactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    message_id uuid NOT NULL,
    user_id text NOT NULL,
    emoji text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sender_id text NOT NULL,
    content text,
    image_url text,
    reply_to_id uuid,
    file_type text,
    edited_at timestamp with time zone,
    seen_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    group_id uuid,
    is_spoiler boolean DEFAULT false NOT NULL
);


--
-- Name: mute_status; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mute_status (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    muted_user text NOT NULL,
    muted_by text NOT NULL,
    is_muted boolean DEFAULT true NOT NULL,
    muted_at timestamp with time zone DEFAULT now() NOT NULL,
    unmuted_at timestamp with time zone
);


--
-- Name: user_notify_prefs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_notify_prefs (
    user_name text NOT NULL,
    tg_webhook_url text,
    shared_secret text,
    enabled boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: user_presence; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_presence (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_name text NOT NULL,
    is_online boolean DEFAULT false NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: user_read_state; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_read_state (
    user_name text NOT NULL,
    last_read_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: admin_roles admin_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_roles
    ADD CONSTRAINT admin_roles_pkey PRIMARY KEY (id);


--
-- Name: admin_roles admin_roles_user_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_roles
    ADD CONSTRAINT admin_roles_user_name_key UNIQUE (user_name);


--
-- Name: app_settings app_settings_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_settings
    ADD CONSTRAINT app_settings_key_key UNIQUE (key);


--
-- Name: app_settings app_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_settings
    ADD CONSTRAINT app_settings_pkey PRIMARY KEY (id);


--
-- Name: banned_users banned_users_banned_user_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.banned_users
    ADD CONSTRAINT banned_users_banned_user_key UNIQUE (banned_user);


--
-- Name: banned_users banned_users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.banned_users
    ADD CONSTRAINT banned_users_pkey PRIMARY KEY (id);


--
-- Name: bot_session bot_session_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bot_session
    ADD CONSTRAINT bot_session_pkey PRIMARY KEY (key);


--
-- Name: effect_triggers effect_triggers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.effect_triggers
    ADD CONSTRAINT effect_triggers_pkey PRIMARY KEY (id);


--
-- Name: game_scores game_scores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_scores
    ADD CONSTRAINT game_scores_pkey PRIMARY KEY (id);


--
-- Name: game_scores game_scores_player_name_game_type_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_scores
    ADD CONSTRAINT game_scores_player_name_game_type_key UNIQUE (player_name, game_type);


--
-- Name: game_sessions game_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_sessions
    ADD CONSTRAINT game_sessions_pkey PRIMARY KEY (id);


--
-- Name: message_edit_history message_edit_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message_edit_history
    ADD CONSTRAINT message_edit_history_pkey PRIMARY KEY (id);


--
-- Name: message_reactions message_reactions_message_id_user_id_emoji_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message_reactions
    ADD CONSTRAINT message_reactions_message_id_user_id_emoji_key UNIQUE (message_id, user_id, emoji);


--
-- Name: message_reactions message_reactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message_reactions
    ADD CONSTRAINT message_reactions_pkey PRIMARY KEY (id);


--
-- Name: messages messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_pkey PRIMARY KEY (id);


--
-- Name: mute_status mute_status_muted_user_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mute_status
    ADD CONSTRAINT mute_status_muted_user_key UNIQUE (muted_user);


--
-- Name: mute_status mute_status_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mute_status
    ADD CONSTRAINT mute_status_pkey PRIMARY KEY (id);


--
-- Name: user_notify_prefs user_notify_prefs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_notify_prefs
    ADD CONSTRAINT user_notify_prefs_pkey PRIMARY KEY (user_name);


--
-- Name: user_presence user_presence_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_presence
    ADD CONSTRAINT user_presence_pkey PRIMARY KEY (id);


--
-- Name: user_presence user_presence_user_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_presence
    ADD CONSTRAINT user_presence_user_name_key UNIQUE (user_name);


--
-- Name: user_read_state user_read_state_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_read_state
    ADD CONSTRAINT user_read_state_pkey PRIMARY KEY (user_name);


--
-- Name: idx_messages_group_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_messages_group_id ON public.messages USING btree (group_id);


--
-- Name: messages trg_enforce_message_limit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_enforce_message_limit AFTER INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.enforce_message_limit();


--
-- Name: game_sessions game_sessions_message_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.game_sessions
    ADD CONSTRAINT game_sessions_message_id_fkey FOREIGN KEY (message_id) REFERENCES public.messages(id) ON DELETE CASCADE;


--
-- Name: message_edit_history message_edit_history_message_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message_edit_history
    ADD CONSTRAINT message_edit_history_message_id_fkey FOREIGN KEY (message_id) REFERENCES public.messages(id) ON DELETE CASCADE;


--
-- Name: message_reactions message_reactions_message_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message_reactions
    ADD CONSTRAINT message_reactions_message_id_fkey FOREIGN KEY (message_id) REFERENCES public.messages(id) ON DELETE CASCADE;


--
-- Name: messages messages_reply_to_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_reply_to_id_fkey FOREIGN KEY (reply_to_id) REFERENCES public.messages(id) ON DELETE SET NULL;


--
-- Name: admin_roles Admin delete admin_roles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin delete admin_roles" ON public.admin_roles FOR DELETE TO authenticated USING (public.is_admin());


--
-- Name: mute_status Admin delete mute; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin delete mute" ON public.mute_status FOR DELETE TO authenticated USING (public.is_admin());


--
-- Name: game_scores Admin delete score; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin delete score" ON public.game_scores FOR DELETE TO authenticated USING (public.is_admin());


--
-- Name: app_settings Admin delete settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin delete settings" ON public.app_settings FOR DELETE TO authenticated USING (public.is_admin());


--
-- Name: admin_roles Admin insert admin_roles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin insert admin_roles" ON public.admin_roles FOR INSERT TO authenticated WITH CHECK (public.is_admin());


--
-- Name: mute_status Admin insert mute; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin insert mute" ON public.mute_status FOR INSERT TO authenticated WITH CHECK (public.is_admin());


--
-- Name: app_settings Admin insert settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin insert settings" ON public.app_settings FOR INSERT TO authenticated WITH CHECK (public.is_admin());


--
-- Name: admin_roles Admin update admin_roles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin update admin_roles" ON public.admin_roles FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


--
-- Name: mute_status Admin update mute; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin update mute" ON public.mute_status FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


--
-- Name: app_settings Admin update settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin update settings" ON public.app_settings FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


--
-- Name: banned_users Admin write banned del; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin write banned del" ON public.banned_users FOR DELETE TO authenticated USING (public.is_admin());


--
-- Name: banned_users Admin write banned ins; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin write banned ins" ON public.banned_users FOR INSERT TO authenticated WITH CHECK (public.is_admin());


--
-- Name: banned_users Admin write banned upd; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin write banned upd" ON public.banned_users FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());


--
-- Name: messages Allow admin bot insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow admin bot insert" ON public.messages FOR INSERT WITH CHECK ((sender_id = '9f7ebbe0-4039-4eb8-aa75-496a34f17760'::text));


--
-- Name: user_presence Allow anon read presence; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow anon read presence" ON public.user_presence FOR SELECT USING (true);


--
-- Name: messages Anyone can delete messages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can delete messages" ON public.messages FOR DELETE USING (true);


--
-- Name: messages Auth delete own or admin messages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth delete own or admin messages" ON public.messages FOR DELETE TO authenticated USING (((sender_id = (auth.uid())::text) OR public.is_admin()));


--
-- Name: message_reactions Auth delete own or admin reaction; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth delete own or admin reaction" ON public.message_reactions FOR DELETE TO authenticated USING (((user_id = (auth.uid())::text) OR public.is_admin()));


--
-- Name: message_edit_history Auth insert edit history; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth insert edit history" ON public.message_edit_history FOR INSERT TO authenticated WITH CHECK (true);


--
-- Name: effect_triggers Auth insert effect_triggers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth insert effect_triggers" ON public.effect_triggers FOR INSERT TO authenticated WITH CHECK (true);


--
-- Name: messages Auth insert own messages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth insert own messages" ON public.messages FOR INSERT TO authenticated WITH CHECK ((sender_id = (auth.uid())::text));


--
-- Name: message_reactions Auth insert own reaction; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth insert own reaction" ON public.message_reactions FOR INSERT TO authenticated WITH CHECK ((user_id = (auth.uid())::text));


--
-- Name: game_scores Auth insert own score; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth insert own score" ON public.game_scores FOR INSERT TO authenticated WITH CHECK (((player_name = public.current_display_name()) OR public.is_admin()));


--
-- Name: user_presence Auth insert presence; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth insert presence" ON public.user_presence FOR INSERT TO authenticated WITH CHECK (true);


--
-- Name: admin_roles Auth read admin_roles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth read admin_roles" ON public.admin_roles FOR SELECT TO authenticated USING (true);


--
-- Name: user_read_state Auth read all read_state; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth read all read_state" ON public.user_read_state FOR SELECT TO authenticated USING (true);


--
-- Name: banned_users Auth read banned; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth read banned" ON public.banned_users FOR SELECT TO authenticated USING (true);


--
-- Name: message_edit_history Auth read edit history; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth read edit history" ON public.message_edit_history FOR SELECT TO authenticated USING (true);


--
-- Name: effect_triggers Auth read effect_triggers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth read effect_triggers" ON public.effect_triggers FOR SELECT TO authenticated USING (true);


--
-- Name: game_sessions Auth read game sessions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth read game sessions" ON public.game_sessions FOR SELECT TO authenticated USING (true);


--
-- Name: mute_status Auth read mute; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth read mute" ON public.mute_status FOR SELECT TO authenticated USING (true);


--
-- Name: user_notify_prefs Auth read own notify_prefs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth read own notify_prefs" ON public.user_notify_prefs FOR SELECT TO authenticated USING ((user_name = public.current_display_name()));


--
-- Name: user_presence Auth read presence; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth read presence" ON public.user_presence FOR SELECT TO authenticated USING (true);


--
-- Name: message_reactions Auth read reactions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth read reactions" ON public.message_reactions FOR SELECT TO authenticated USING (true);


--
-- Name: game_scores Auth read scores; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth read scores" ON public.game_scores FOR SELECT TO authenticated USING (true);


--
-- Name: app_settings Auth read settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth read settings" ON public.app_settings FOR SELECT TO authenticated USING (true);


--
-- Name: user_notify_prefs Auth update own notify_prefs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth update own notify_prefs" ON public.user_notify_prefs FOR UPDATE TO authenticated USING ((user_name = public.current_display_name())) WITH CHECK ((user_name = public.current_display_name()));


--
-- Name: messages Auth update own or admin messages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth update own or admin messages" ON public.messages FOR UPDATE TO authenticated USING (((sender_id = (auth.uid())::text) OR public.is_admin())) WITH CHECK (((sender_id = (auth.uid())::text) OR public.is_admin()));


--
-- Name: message_reactions Auth update own reaction; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth update own reaction" ON public.message_reactions FOR UPDATE TO authenticated USING ((user_id = (auth.uid())::text)) WITH CHECK ((user_id = (auth.uid())::text));


--
-- Name: user_read_state Auth update own read_state; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth update own read_state" ON public.user_read_state FOR UPDATE TO authenticated USING ((user_name = public.current_display_name())) WITH CHECK ((user_name = public.current_display_name()));


--
-- Name: game_scores Auth update own score; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth update own score" ON public.game_scores FOR UPDATE TO authenticated USING (((player_name = public.current_display_name()) OR public.is_admin())) WITH CHECK (((player_name = public.current_display_name()) OR public.is_admin()));


--
-- Name: user_presence Auth update presence; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth update presence" ON public.user_presence FOR UPDATE TO authenticated USING (true) WITH CHECK (true);


--
-- Name: user_notify_prefs Auth upsert own notify_prefs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth upsert own notify_prefs" ON public.user_notify_prefs FOR INSERT TO authenticated WITH CHECK ((user_name = public.current_display_name()));


--
-- Name: user_read_state Auth upsert own read_state; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth upsert own read_state" ON public.user_read_state FOR INSERT TO authenticated WITH CHECK ((user_name = public.current_display_name()));


--
-- Name: game_sessions Auth write game sessions del; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth write game sessions del" ON public.game_sessions FOR DELETE TO authenticated USING (((created_by = public.current_display_name()) OR public.is_admin()));


--
-- Name: game_sessions Auth write game sessions ins; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth write game sessions ins" ON public.game_sessions FOR INSERT TO authenticated WITH CHECK (true);


--
-- Name: game_sessions Auth write game sessions upd; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Auth write game sessions upd" ON public.game_sessions FOR UPDATE TO authenticated USING (true) WITH CHECK (true);


--
-- Name: messages Authenticated read messages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated read messages" ON public.messages FOR SELECT TO authenticated USING (true);


--
-- Name: admin_roles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;

--
-- Name: app_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: banned_users; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.banned_users ENABLE ROW LEVEL SECURITY;

--
-- Name: bot_session; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.bot_session ENABLE ROW LEVEL SECURITY;

--
-- Name: effect_triggers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.effect_triggers ENABLE ROW LEVEL SECURITY;

--
-- Name: game_scores; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.game_scores ENABLE ROW LEVEL SECURITY;

--
-- Name: game_sessions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.game_sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: message_edit_history; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.message_edit_history ENABLE ROW LEVEL SECURITY;

--
-- Name: message_reactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;

--
-- Name: messages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

--
-- Name: mute_status; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.mute_status ENABLE ROW LEVEL SECURITY;

--
-- Name: bot_session service role only; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "service role only" ON public.bot_session TO service_role USING (true) WITH CHECK (true);


--
-- Name: user_notify_prefs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_notify_prefs ENABLE ROW LEVEL SECURITY;

--
-- Name: user_presence; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_presence ENABLE ROW LEVEL SECURITY;

--
-- Name: user_read_state; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_read_state ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--

\unrestrict RpIu9ilbp08tLanpAPSgC1oLm0Lc7SR3gkEL1cDaRtAzo7EU0bYrdFUsZdFlz9m

