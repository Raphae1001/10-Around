-- people_around(p_lat, p_lng): aggregated count of OTHER members near a
-- point, for the map / Minyanim screens.
--
-- Privacy (App Store 5.1.2): returns a number only, never positions or ids;
-- under 3 people the count is withheld entirely (bucket 'lt3', count null).
--
-- Source: member_presence (opt-in "nearby alerts" presence, coarse geohash-6
-- zones refreshed by the app). A member counts when their zone centre is
-- within 1 km, they are opted in (opt_out = false, level <> 'off') and seen
-- within app_config.presence_freshness_minutes (default 20). The caller is
-- never counted.

CREATE OR REPLACE FUNCTION public.people_around(p_lat double precision, p_lng double precision)
RETURNS json
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  _uid uuid := auth.uid();
  _freshness int := public.get_app_config_int('presence_freshness_minutes', 20);
  _n int;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF p_lat IS NULL OR p_lng IS NULL
     OR p_lat NOT BETWEEN -90 AND 90 OR p_lng NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'invalid coordinates';
  END IF;

  SELECT COUNT(DISTINCT mp.user_id)::int INTO _n
  FROM public.member_presence mp
  JOIN public._geohash6_zones_in_radius(p_lat, p_lng, 1000) z ON z.zone = mp.zone
  JOIN auth.users u ON u.id = mp.user_id
  WHERE mp.user_id <> _uid
    AND mp.opt_out = false
    AND mp.presence_level <> 'off'
    AND mp.last_seen_at > now() - make_interval(mins => _freshness);

  IF COALESCE(_n, 0) < 3 THEN
    RETURN json_build_object('bucket', 'lt3', 'count', NULL);
  END IF;
  RETURN json_build_object('bucket', 'n', 'count', _n);
END;
$$;

REVOKE ALL ON FUNCTION public.people_around(double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.people_around(double precision, double precision) TO authenticated;
