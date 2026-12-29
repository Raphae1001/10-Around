-- App Store review: demo account and sample content. NOT a migration: run by hand.
--
--   1. Replace <REVIEW_EMAIL> below, then run this file in the Supabase SQL editor.
--   2. Set the password (choose it yourself, never commit it):
--        UPDATE auth.users
--           SET encrypted_password = extensions.crypt('<PASSWORD>', extensions.gen_salt('bf'))
--         WHERE id = '00000000-0000-4000-8000-00000000d3b1'::uuid;
--   3. Once the review is over, run revert.sql.
--
-- Only the review account sees the samples; other users are not affected. Contents, kept
-- alive by the cron job refresh-app-review-demo (every minute):
--   * 5 locked sample members (random passwords, @invalid.example e-mails).
--   * Sample minyan A (live, 9 of 10 people) and B (starts in about 55 minutes), shown next
--     to the reviewer wherever they are, each with a conversation.
--   * A city group "Demo City (App Review)" with 3 other travelers and a conversation.
--   * Three past minyanim in the review account's history.
--   * Blocks made by the review account are lifted after 10 minutes, so it is never empty.
-- Safe to run again: an existing review account keeps its password.

BEGIN;

-- 1. Accounts
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT * FROM (VALUES
      ('00000000-0000-4000-8000-00000000d3a0'::uuid, 'demo-community@invalid.example', 'Michael R.'),
      ('00000000-0000-4000-8000-00000000d3c1'::uuid, 'demo-daniel@invalid.example',    'Daniel C.'),
      ('00000000-0000-4000-8000-00000000d3c2'::uuid, 'demo-sarah@invalid.example',     'Sarah L.'),
      ('00000000-0000-4000-8000-00000000d3c3'::uuid, 'demo-david@invalid.example',     'David M.'),
      ('00000000-0000-4000-8000-00000000d3c4'::uuid, 'demo-rachel@invalid.example',    'Rachel B.'),
      ('00000000-0000-4000-8000-00000000d3b1'::uuid, '<REVIEW_EMAIL>', 'App Review')
    ) AS t(id, email, full_name)
  LOOP
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            confirmation_token, recovery_token, email_change, email_change_token_new,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at, is_anonymous)
    VALUES ('00000000-0000-0000-0000-000000000000', rec.id, 'authenticated', 'authenticated', rec.email,
            extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(),
            '', '', '', '',
            '{"provider":"email","providers":["email"]}',
            jsonb_build_object('full_name', rec.full_name), now(), now(), false)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
    VALUES (gen_random_uuid(), rec.id, rec.id::text, 'email',
            jsonb_build_object('sub', rec.id::text, 'email', rec.email, 'email_verified', true), now(), now())
    ON CONFLICT (provider_id, provider) DO NOTHING;
  END LOOP;

  UPDATE public.profiles SET show_name = true
   WHERE id::text LIKE '00000000-0000-4000-8000-00000000d3%';
  UPDATE public.profiles
     SET first_name = 'App', last_name = 'Review', terms_accepted_at = COALESCE(terms_accepted_at, now())
   WHERE id = '00000000-0000-4000-8000-00000000d3b1'::uuid;
END $$;

-- 2. Samples shown next to the reviewer. Their stored coordinates are in the ocean, so they never
--    get in the way of a minyan created for real; the anchor below decides where they are shown.
CREATE TABLE IF NOT EXISTS public.app_review_demo_anchor (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  anchor_lat double precision NOT NULL,
  anchor_lng double precision NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Only the SECURITY DEFINER functions below touch it: no policy, no grant.
ALTER TABLE public.app_review_demo_anchor ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_review_demo_anchor FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._app_review_demo_relocate(m public.minyanim, la double precision, ln double precision)
RETURNS public.minyanim
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'extensions'
AS $$
  SELECT jsonb_populate_record(NULL::public.minyanim, to_jsonb(m) || jsonb_build_object(
    'latitude',  la + CASE WHEN m.message LIKE '%Sample minyan A' THEN 0.0020 ELSE -0.0015 END,
    'longitude', ln + CASE WHEN m.message LIKE '%Sample minyan A' THEN 0.0010 ELSE 0.0025 END,
    'location',  extensions.ST_SetSRID(extensions.ST_MakePoint(
                   ln + CASE WHEN m.message LIKE '%Sample minyan A' THEN 0.0010 ELSE 0.0025 END,
                   la + CASE WHEN m.message LIKE '%Sample minyan A' THEN 0.0020 ELSE -0.0015 END), 4326)::extensions.geography::text));
$$;

REVOKE ALL ON FUNCTION public._app_review_demo_relocate(public.minyanim, double precision, double precision)
  FROM PUBLIC, anon, authenticated;

-- Used until the reviewer allows location (Apple Park).
INSERT INTO public.app_review_demo_anchor (user_id, anchor_lat, anchor_lng)
VALUES ('00000000-0000-4000-8000-00000000d3b1', 37.3349, -122.0090)
ON CONFLICT (user_id) DO NOTHING;

-- Same behaviour as production for everyone; the samples are added for the review account only.
CREATE OR REPLACE FUNCTION public.nearby_minyanim(lat double precision, lng double precision, radius_m integer DEFAULT 1000)
RETURNS SETOF minyanim
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
  is_reviewer constant boolean := COALESCE(auth.uid() = '00000000-0000-4000-8000-00000000d3b1'::uuid, false);
BEGIN
  IF is_reviewer AND lat IS NOT NULL AND lng IS NOT NULL THEN
    INSERT INTO public.app_review_demo_anchor (user_id, anchor_lat, anchor_lng)
    VALUES (auth.uid(), lat, lng)
    ON CONFLICT (user_id) DO UPDATE
      SET anchor_lat = EXCLUDED.anchor_lat, anchor_lng = EXCLUDED.anchor_lng, updated_at = now();
  END IF;

  RETURN QUERY
  SELECT u.* FROM (
    SELECT m.* FROM public.minyanim m
    WHERE m.expires_at > now()
      AND COALESCE(m.message, '') NOT LIKE '[App Review demo]%'
      AND (m.type = 'street' OR (m.type = 'scheduled' AND m.scheduled_at IS NOT NULL))
      AND extensions.ST_DWithin(m.location, extensions.ST_SetSRID(extensions.ST_MakePoint(lng, lat), 4326)::extensions.geography, radius_m)
    UNION ALL
    SELECT (public._app_review_demo_relocate(d, lat, lng)).*
    FROM public.minyanim d
    WHERE is_reviewer AND d.expires_at > now() AND d.message LIKE '[App Review demo]%'
  ) u
  ORDER BY u.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_minyan_by_id(_id uuid)
RETURNS SETOF minyanim
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
  SELECT (s.r).*
  FROM (
    SELECT CASE
             WHEN m.message LIKE '[App Review demo]%' AND a.user_id IS NOT NULL
               THEN public._app_review_demo_relocate(m, a.anchor_lat, a.anchor_lng)
             ELSE m
           END AS r
    FROM public.minyanim m
    LEFT JOIN public.app_review_demo_anchor a ON a.user_id = auth.uid()
    WHERE m.id = _id
  ) s;
$$;

-- 3. Helpers (not callable by app users)
CREATE OR REPLACE FUNCTION public._app_review_demo_uid(_who text)
RETURNS uuid
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE _who
    WHEN 'michael'  THEN '00000000-0000-4000-8000-00000000d3a0'::uuid
    WHEN 'reviewer' THEN '00000000-0000-4000-8000-00000000d3b1'::uuid
    WHEN 'daniel'   THEN '00000000-0000-4000-8000-00000000d3c1'::uuid
    WHEN 'sarah'    THEN '00000000-0000-4000-8000-00000000d3c2'::uuid
    WHEN 'david'    THEN '00000000-0000-4000-8000-00000000d3c3'::uuid
    WHEN 'rachel'   THEN '00000000-0000-4000-8000-00000000d3c4'::uuid
  END;
$$;

-- (Re)writes the sample conversation of one chat. Script A = live minyan, B = later minyan,
-- C = city group. Members are the authors of the script; existing sample messages are replaced.
CREATE OR REPLACE FUNCTION public._app_review_demo_seed_chat(_thread uuid, _script text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  msg record;
  uid uuid;
BEGIN
  DELETE FROM public.chat_messages
   WHERE thread_id = _thread
     AND user_id IN (SELECT public._app_review_demo_uid(w)
                       FROM unnest(ARRAY['michael','reviewer','daniel','sarah','david','rachel']) AS w);

  FOR msg IN
    SELECT who, body, ago
      FROM (VALUES
        ('A', 'michael',  'Shalom everyone, thank you for coming. We are meeting by the main entrance.', interval '22 minutes'),
        ('A', 'daniel',   'I am already here. I will wait next to the door.', interval '19 minutes'),
        ('A', 'sarah',    'On my way, I should be there in two minutes.', interval '16 minutes'),
        ('A', 'david',    'I brought two extra siddurim if anyone needs one.', interval '13 minutes'),
        ('A', 'michael',  'Wonderful. We are nine now, we only need one more person to start.', interval '10 minutes'),
        ('A', 'reviewer', 'Thank you, I am coming too. See you in a few minutes.', interval '6 minutes'),
        ('A', 'daniel',   'Great, that makes ten!', interval '3 minutes'),

        ('B', 'sarah',    'Hi all, I am organizing the later Mincha. I can open the room ten minutes early.', interval '55 minutes'),
        ('B', 'rachel',   'Thank you Sarah! Is there parking nearby?', interval '49 minutes'),
        ('B', 'sarah',    'Yes, there is a small lot behind the building.', interval '47 minutes'),
        ('B', 'david',    'I will come as well. Should I bring a siddur?', interval '35 minutes'),
        ('B', 'sarah',    'We have enough, just bring yourself.', interval '33 minutes'),
        ('B', 'reviewer', 'Count me in, thank you for organizing.', interval '20 minutes'),
        ('B', 'rachel',   'See you all later!', interval '12 minutes'),

        ('C', 'sarah',    'Hi everyone, I am in town until Friday. Does anyone know a good Shacharit minyan near the center?', interval '3 hours'),
        ('C', 'david',    'Welcome Sarah! There is one every morning at 7:30. I can send you the address.', interval '160 minutes'),
        ('C', 'daniel',   'I arrive tomorrow. Happy to join for Mincha if we are ten.', interval '135 minutes'),
        ('C', 'sarah',    'That would be great, thank you both.', interval '2 hours'),
        ('C', 'david',    'Let us plan Mincha tomorrow at 1:30 pm. Does that work?', interval '90 minutes'),
        ('C', 'reviewer', 'Works for me, thank you all!', interval '1 hour'),
        ('C', 'daniel',   'Perfect, see you tomorrow.', interval '35 minutes')
      ) AS s(script, who, body, ago)
     WHERE s.script = _script
     ORDER BY s.ago DESC
  LOOP
    uid := public._app_review_demo_uid(msg.who);
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM auth.users WHERE id = uid);
    INSERT INTO public.chat_thread_members (thread_id, user_id) VALUES (_thread, uid) ON CONFLICT DO NOTHING;
    INSERT INTO public.chat_messages (thread_id, user_id, content, created_at)
    VALUES (_thread, uid, msg.body, now() - msg.ago);
  END LOOP;
END;
$$;

-- Re-seeds a chat when its sample conversation is more than 12 hours old (or missing).
CREATE OR REPLACE FUNCTION public._app_review_demo_freshen(_thread uuid, _script text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF _thread IS NULL THEN RETURN; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.chat_messages
     WHERE thread_id = _thread
       AND created_at > now() - interval '12 hours'
       AND user_id IN (SELECT public._app_review_demo_uid(w)
                         FROM unnest(ARRAY['michael','reviewer','daniel','sarah','david','rachel']) AS w)
  ) THEN
    PERFORM public._app_review_demo_seed_chat(_thread, _script);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public._app_review_demo_uid(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._app_review_demo_seed_chat(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._app_review_demo_freshen(uuid, text) FROM PUBLIC, anon, authenticated;

-- 4. Routine that keeps everything fresh
CREATE OR REPLACE FUNCTION public.refresh_app_review_demo()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  michael  constant uuid := public._app_review_demo_uid('michael');
  reviewer constant uuid := public._app_review_demo_uid('reviewer');
  sarah    constant uuid := public._app_review_demo_uid('sarah');
  city_label constant text := 'Demo City (App Review)';
  v_city text := public.stay_city_key('Demo City (App Review)');
  code text;
  who text;
  creator uuid;
  uid uuid;
  m uuid;
  th uuid;
  s uuid;
  s_end date;
  note text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = michael) THEN
    RETURN;
  END IF;

  -- Sample minyan A (live now, 9 people, created by Michael) and B (scheduled, created by Sarah)
  FOREACH code IN ARRAY ARRAY['A', 'B'] LOOP
    creator := CASE code WHEN 'A' THEN michael ELSE sarah END;
    PERFORM set_config('request.jwt.claims', json_build_object('sub', creator, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', creator::text, true);

    SELECT id INTO m FROM public.minyanim
     WHERE message = '[App Review demo] Sample minyan ' || code
       AND expires_at > now()
     ORDER BY created_at DESC LIMIT 1;

    IF m IS NULL THEN
      IF code = 'A' THEN
        INSERT INTO public.minyanim (creator_id, type, prayer, address, latitude, longitude,
                                     extra_present, expires_at, city, message)
        VALUES (creator, 'street', 'mincha', 'Sample location (App Review demo)', 0.0, -30.0,
                9, now() + interval '60 minutes', 'Demo', '[App Review demo] Sample minyan A')
        RETURNING id INTO m;
      ELSE
        INSERT INTO public.minyanim (creator_id, type, prayer, address, latitude, longitude,
                                     extra_present, scheduled_at, expires_at, city, message)
        VALUES (creator, 'scheduled', 'mincha', 'Sample location (App Review demo)', 0.0, -30.1,
                4, now() + interval '55 minutes', now() + interval '95 minutes', 'Demo', '[App Review demo] Sample minyan B')
        RETURNING id INTO m;
      END IF;
    ELSIF code = 'A' THEN
      -- A: while nobody has joined, keep it "just started". Once someone joined it follows the
      -- normal life of a minyan, and the next run creates a fresh one as soon as it has ended.
      IF NOT EXISTS (SELECT 1 FROM public.minyan_participants WHERE minyan_id = m) THEN
        UPDATE public.minyanim
           SET created_at = now(), expires_at = now() + interval '60 minutes',
               confirmed_at = NULL, arrival_deadline = NULL, confirmation_path = NULL,
               awaiting_creator_decision = false
         WHERE id = m AND created_at < now() - interval '5 minutes';
        IF FOUND THEN
          DELETE FROM public.minyan_confirmations WHERE minyan_id = m;
        END IF;
      END IF;
    ELSE
      -- B: always kept ~55 minutes ahead, even when someone joined, so its chat is permanent.
      UPDATE public.minyanim
         SET scheduled_at = now() + interval '55 minutes', expires_at = now() + interval '95 minutes'
       WHERE id = m AND scheduled_at < now() + interval '50 minutes';
    END IF;

    SELECT id INTO th FROM public.chat_threads WHERE kind = 'minyan' AND minyan_id = m;
    IF th IS NULL THEN
      INSERT INTO public.chat_threads (kind, minyan_id, title)
      VALUES ('minyan', m, 'Sample location (App Review demo)') RETURNING id INTO th;
    END IF;
    INSERT INTO public.chat_thread_members (thread_id, user_id) VALUES (th, creator) ON CONFLICT DO NOTHING;
    PERFORM public._app_review_demo_freshen(th, code);
  END LOOP;

  -- "Did you make it to the minyan?" prompt, ~2 minutes after someone joined live sample A
  INSERT INTO public.minyan_confirmations (minyan_id, user_id, role)
  SELECT p.minyan_id, p.user_id, 'participant'
    FROM public.minyan_participants p
    JOIN public.minyanim a ON a.id = p.minyan_id
   WHERE a.message = '[App Review demo] Sample minyan A'
     AND p.user_id <> michael
     AND p.joined_at < now() - interval '2 minutes'
  ON CONFLICT (minyan_id, user_id) DO NOTHING;

  -- City group: one stay per traveler, same city, dates always moving forward
  FOREACH who IN ARRAY ARRAY['reviewer', 'daniel', 'sarah', 'david'] LOOP
    uid := public._app_review_demo_uid(who);
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM auth.users WHERE id = uid);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', uid::text, true);

    note := CASE who
      WHEN 'reviewer' THEN 'Here for the week, happy to join any minyan.'
      WHEN 'daniel'   THEN 'Arriving tomorrow, looking for Mincha.'
      WHEN 'sarah'    THEN 'In town until Friday, Shacharit and Mincha.'
      ELSE                 'Local, happy to help make a minyan.'
    END;

    SELECT id, trip_end_date INTO s, s_end FROM public.minyanim
     WHERE type = 'stay' AND creator_id = uid AND public.stay_city_key(address) = v_city
     ORDER BY created_at DESC LIMIT 1;

    IF s IS NULL THEN
      INSERT INTO public.minyanim (creator_id, type, prayer, message, address, latitude, longitude,
                                   is_live, trip_start_date, trip_end_date, trip_prayer_interests,
                                   expires_at, present_count, extra_present)
      VALUES (uid, 'stay', 'mincha', note, city_label, 37.3326, -122.0055,
              false, current_date, current_date + 6,
              '[{"prayer":"mincha","time":"13:30","note":null}]'::jsonb,
              (current_date + 7)::timestamptz, 0, 0);
    ELSIF s_end < current_date + 3 THEN
      UPDATE public.minyanim
         SET trip_start_date = current_date, trip_end_date = current_date + 6,
             expires_at = (current_date + 7)::timestamptz
       WHERE id = s;
    END IF;
  END LOOP;

  SELECT id INTO th FROM public.chat_threads WHERE kind = 'travel_city' AND city_key = v_city;
  IF th IS NULL AND EXISTS (SELECT 1 FROM auth.users WHERE id = reviewer) THEN
    INSERT INTO public.chat_threads (kind, city_key, title) VALUES ('travel_city', v_city, city_label)
    RETURNING id INTO th;
  END IF;
  PERFORM public._app_review_demo_freshen(th, 'C');

  -- The demo account is always a member of every sample chat, so it is never empty.
  IF EXISTS (SELECT 1 FROM auth.users WHERE id = reviewer) THEN
    INSERT INTO public.chat_thread_members (thread_id, user_id)
    SELECT t.id, reviewer
      FROM public.chat_threads t
      LEFT JOIN public.minyanim a ON a.id = t.minyan_id
     WHERE (t.kind = 'minyan' AND a.message IN ('[App Review demo] Sample minyan A', '[App Review demo] Sample minyan B')
            AND a.expires_at > now())
        OR (t.kind = 'travel_city' AND t.city_key = v_city)
    ON CONFLICT DO NOTHING;

    -- Blocks made by the demo account are lifted after 10 minutes: the content comes back.
    DELETE FROM public.user_blocks
     WHERE blocker_id = reviewer AND created_at < now() - interval '10 minutes';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_app_review_demo() FROM PUBLIC, anon, authenticated;

-- 5. Past minyanim for the History section
DELETE FROM public.minyan_history
 WHERE user_id = '00000000-0000-4000-8000-00000000d3b1'::uuid AND city = 'Demo City';
INSERT INTO public.minyan_history (user_id, minyan_id, kind, prayer, city, starts_at, ended_at,
                                   reached, final_count, role, joined_at)
SELECT '00000000-0000-4000-8000-00000000d3b1'::uuid, gen_random_uuid(), h.kind::public.minyan_type, h.prayer::public.minyan_prayer,
       'Demo City', now() - h.ago, now() - h.ago + interval '10 minutes', h.final_count >= 10, h.final_count, h.role, now() - h.ago
  FROM (VALUES
    ('street',    'mincha',    interval '2 days',  11, 'participant'),
    ('scheduled', 'shacharit', interval '5 days',  10, 'creator'),
    ('street',    'maariv',    interval '9 days',   7, 'participant')
  ) AS h(kind, prayer, ago, final_count, role);

-- 6. First run, then every minute
DELETE FROM public.minyanim WHERE message LIKE '[App Review demo]%';
SELECT public.refresh_app_review_demo();
SELECT cron.schedule('refresh-app-review-demo', '* * * * *', 'SELECT public.refresh_app_review_demo();');

COMMIT;
