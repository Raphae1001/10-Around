-- Atomic creation RPCs for v2 clients.
--
-- 1. create_scheduled_minyan(): closes the scheduled-flow TOCTOU race
--    (client did count_minyanim_within, then a separate INSERT, then a
--    separate participant INSERT). Duplicate check (200 m, ±30 min, live
--    street + scheduled), insert and the creator's participant row now
--    happen in one transaction under an advisory lock.
--
-- 2. create_street_minyan_v2(): same as create_street_minyan() plus the
--    city (for share previews — city only, never the address) and the
--    creator's participant row (ready_now = true) in the same transaction.
--    A new name rather than an overload: adding a defaulted parameter to
--    create_street_minyan would make PostgREST calls from v1 clients
--    ambiguous. create_street_minyan() itself is left untouched.
--
-- Both take the same regional advisory lock (geohash-4 cell, ~20-40 km), so
-- two different people creating at the same spot at the same time are
-- serialized and the second one gets 'duplicate_nearby'. Volume is tiny, so
-- the coarse lock costs nothing in practice.
--
-- Errors (matched by src/lib/minyan-publish.ts): 'duplicate_nearby',
-- 'not authenticated'; anything else is shown as a generic publish failure.
--
-- IMPORTANT for callers: the creator's participant row is created here —
-- do NOT insert it again from the client (unique (minyan_id, user_id)).

CREATE OR REPLACE FUNCTION public._minyan_create_region_lock(_lat double precision, _lng double precision)
RETURNS void
LANGUAGE sql
VOLATILE
SET search_path = public
AS $$
  SELECT pg_advisory_xact_lock(
    hashtext('minyan_create_region')::int,
    hashtext(left(public._geohash6_encode(_lat, _lng), 4))::int
  );
$$;

REVOKE ALL ON FUNCTION public._minyan_create_region_lock(double precision, double precision) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_scheduled_minyan(
  _prayer public.minyan_prayer,
  _message text,
  _address text,
  _city text,
  _lat double precision,
  _lng double precision,
  _scheduled_at timestamptz,
  _expires_at timestamptz DEFAULT NULL
)
RETURNS SETOF public.minyanim
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  _uid uuid := auth.uid();
  _new_id uuid;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF _address IS NULL OR btrim(_address) = '' THEN
    RAISE EXCEPTION 'address required';
  END IF;
  IF _lat IS NULL OR _lng IS NULL THEN
    RAISE EXCEPTION 'coordinates required';
  END IF;
  IF _scheduled_at IS NULL THEN
    RAISE EXCEPTION 'scheduled_at required';
  END IF;
  IF _scheduled_at <= now() THEN
    RAISE EXCEPTION 'scheduled_at must be in the future';
  END IF;

  PERFORM public._minyan_create_region_lock(_lat, _lng);

  IF public.count_minyanim_within(_lat, _lng, 200, _scheduled_at) > 0 THEN
    RAISE EXCEPTION 'duplicate_nearby';
  END IF;

  -- present_count / extra_present / expires_at are normalised by
  -- enforce_minyan_constraints (expires_at = scheduled_at + 10 min).
  INSERT INTO public.minyanim (
    creator_id, type, prayer, message, address, city, latitude, longitude,
    is_live, scheduled_at, present_count, extra_present, expires_at
  )
  VALUES (
    _uid, 'scheduled', _prayer, _message, _address, NULLIF(btrim(_city), ''), _lat, _lng,
    false, _scheduled_at, 0, 0, COALESCE(_expires_at, _scheduled_at + interval '10 minutes')
  )
  RETURNING id INTO _new_id;

  INSERT INTO public.minyan_participants (minyan_id, user_id)
  VALUES (_new_id, _uid);

  RETURN QUERY SELECT * FROM public.minyanim WHERE id = _new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_scheduled_minyan(public.minyan_prayer, text, text, text, double precision, double precision, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_scheduled_minyan(public.minyan_prayer, text, text, text, double precision, double precision, timestamptz, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_street_minyan_v2(
  _prayer public.minyan_prayer,
  _message text,
  _address text,
  _city text,
  _lat double precision,
  _lng double precision,
  _scheduled_at timestamptz,
  _extra_present integer,
  _expires_at timestamptz
)
RETURNS SETOF public.minyanim
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  _uid uuid := auth.uid();
  _start timestamptz := COALESCE(_scheduled_at, now());
  _new_id uuid;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF _lat IS NULL OR _lng IS NULL THEN
    RAISE EXCEPTION 'coordinates required';
  END IF;

  -- Same per-creator lock as create_street_minyan (serializes against a v1
  -- client of the same user) plus the shared regional lock.
  PERFORM pg_advisory_xact_lock(hashtext(_uid::text));
  PERFORM public._minyan_create_region_lock(_lat, _lng);

  IF public.count_minyanim_within(_lat, _lng, 200, _start) > 0 THEN
    RAISE EXCEPTION 'duplicate_nearby';
  END IF;

  INSERT INTO public.minyanim (
    creator_id, type, prayer, message, address, city, latitude, longitude,
    is_live, scheduled_at, extra_present, expires_at
  )
  VALUES (
    _uid, 'street', _prayer, _message, _address, NULLIF(btrim(_city), ''), _lat, _lng,
    true, _scheduled_at, GREATEST(0, COALESCE(_extra_present, 0)), _expires_at
  )
  RETURNING id INTO _new_id;

  INSERT INTO public.minyan_participants (minyan_id, user_id, ready_now)
  VALUES (_new_id, _uid, true);

  RETURN QUERY SELECT * FROM public.minyanim WHERE id = _new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_street_minyan_v2(public.minyan_prayer, text, text, text, double precision, double precision, timestamptz, integer, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_street_minyan_v2(public.minyan_prayer, text, text, text, double precision, double precision, timestamptz, integer, timestamptz) TO authenticated;
