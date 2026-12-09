-- Other members' names stay hidden ("User") unless the member opted in. profiles.show_name is
-- false by default; the chat and the travelers list only display a name when it is true.
-- The App Review sample members are opted in so reviewers see distinct people.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS show_name boolean NOT NULL DEFAULT false;

-- Column-level SELECT grants on profiles: other members' show_name must be readable by the chat.
GRANT SELECT (show_name) ON public.profiles TO authenticated;

UPDATE public.profiles SET show_name = true
 WHERE id IN (
   '00000000-0000-4000-8000-00000000d3a0',
   '00000000-0000-4000-8000-00000000d3c1',
   '00000000-0000-4000-8000-00000000d3c2',
   '00000000-0000-4000-8000-00000000d3c3',
   '00000000-0000-4000-8000-00000000d3c4'
 );

-- list_city_peers now also returns show_name, and only returns a real display name for the
-- caller or for opted-in members.
DROP FUNCTION IF EXISTS public.list_city_peers(text, date, date);

CREATE FUNCTION public.list_city_peers(_city_key text, _from date, _to date)
RETURNS TABLE(
  user_id uuid,
  display_name text,
  avatar_url text,
  date_start date,
  date_end date,
  note text,
  trip_prayer_interests jsonb,
  is_me boolean,
  show_name boolean
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.minyanim m
    WHERE m.type = 'stay'
      AND m.creator_id = _uid
      AND m.expires_at > now()
      AND public.stay_city_key(m.address) = _city_key
      AND m.trip_start_date <= _to
      AND m.trip_end_date >= _from
  ) THEN
    RAISE EXCEPTION 'not a traveler in this city for these dates';
  END IF;

  RETURN QUERY
    SELECT m.creator_id,
           CASE WHEN m.creator_id = _uid OR COALESCE(p.show_name, false)
                THEN COALESCE(p.display_name, 'Traveler')
                ELSE 'Traveler' END AS display_name,
           p.avatar_url,
           m.trip_start_date,
           m.trip_end_date,
           m.message AS note,
           m.trip_prayer_interests,
           (m.creator_id = _uid) AS is_me,
           COALESCE(p.show_name, false) AS show_name
    FROM public.minyanim m
    LEFT JOIN public.profiles p ON p.id = m.creator_id
    WHERE m.type = 'stay'
      AND m.expires_at > now()
      AND public.stay_city_key(m.address) = _city_key
      AND m.trip_start_date <= _to
      AND m.trip_end_date >= _from
    ORDER BY m.trip_start_date;
END;
$function$;

REVOKE ALL ON FUNCTION public.list_city_peers(text, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_city_peers(text, date, date) TO authenticated;
