-- nearby_minyanim() used to remember the last position of ANY signed-in caller in
-- app_review_demo_anchor. Only the App Review demo account needs that (to place the sample
-- minyanim on their detail pages), so nobody else's position is stored any more.

CREATE OR REPLACE FUNCTION public.nearby_minyanim(lat double precision, lng double precision, radius_m integer DEFAULT 1000)
RETURNS SETOF minyanim
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
BEGIN
  IF auth.uid() = '00000000-0000-4000-8000-00000000d3b1'::uuid AND lat IS NOT NULL AND lng IS NOT NULL THEN
    INSERT INTO public.app_review_demo_anchor (user_id, anchor_lat, anchor_lng)
    VALUES (auth.uid(), lat, lng)
    ON CONFLICT (user_id) DO UPDATE
      SET anchor_lat = EXCLUDED.anchor_lat, anchor_lng = EXCLUDED.anchor_lng, updated_at = now();
  END IF;

  RETURN QUERY
  SELECT u.* FROM (
    SELECT m.* FROM public.minyanim m
    WHERE m.expires_at > now()
      AND m.message NOT LIKE '[App Review demo]%'
      AND (
        (m.type = 'street'
          AND extensions.ST_DWithin(m.location, extensions.ST_SetSRID(extensions.ST_MakePoint(lng, lat), 4326)::extensions.geography, radius_m))
        OR (m.type = 'scheduled' AND m.scheduled_at IS NOT NULL
          AND extensions.ST_DWithin(m.location, extensions.ST_SetSRID(extensions.ST_MakePoint(lng, lat), 4326)::extensions.geography, radius_m))
      )
    UNION ALL
    SELECT (public._app_review_demo_relocate(d, lat, lng)).*
    FROM public.minyanim d
    WHERE d.expires_at > now() AND d.message LIKE '[App Review demo]%'
  ) u
  ORDER BY u.created_at DESC;
END;
$$;

DELETE FROM public.app_review_demo_anchor WHERE user_id <> '00000000-0000-4000-8000-00000000d3b1';
