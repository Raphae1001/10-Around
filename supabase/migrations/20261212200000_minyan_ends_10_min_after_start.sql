-- Street and scheduled minyanim now end 10 minutes after their start time (scheduled time, or
-- creation time for a "now" street minyan), extended to the arrival deadline once confirmed.
-- The database sets this itself, whatever expires_at the app sends, so it applies to every build.
-- Expired rows are kept 24 hours before being deleted, so "Did you make it?" can still be
-- answered and the minyan chat stays readable. Stays (trips) are unchanged.

CREATE OR REPLACE FUNCTION public.enforce_minyan_constraints()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _max_expiry timestamptz;
  _extra integer;
  _end timestamptz;
BEGIN
  IF NEW.type IN ('scheduled', 'stay') THEN
    _max_expiry := now() + interval '30 days';
  ELSE
    _max_expiry := now() + interval '6 hours';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.creator_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'creator_id must match auth.uid()';
    END IF;

    _extra := GREATEST(0, COALESCE(NEW.extra_present, 0));
    NEW.extra_present := _extra;
    NEW.present_count := _extra;

    IF NEW.type IN ('street', 'scheduled') THEN
      NEW.expires_at := COALESCE(NEW.scheduled_at, NEW.created_at, now()) + interval '10 minutes';
    END IF;

    IF NEW.expires_at IS NULL OR NEW.expires_at > _max_expiry THEN
      NEW.expires_at := _max_expiry;
    END IF;
    IF NEW.expires_at <= now() THEN
      RAISE EXCEPTION 'expires_at must be in the future';
    END IF;

  ELSIF TG_OP = 'UPDATE' THEN
    NEW.creator_id := OLD.creator_id;
    _extra := GREATEST(0, COALESCE(NEW.extra_present, OLD.extra_present, 0));
    NEW.extra_present := _extra;
    NEW.present_count := (
      SELECT COUNT(*)::int FROM public.minyan_participants WHERE minyan_id = NEW.id
    ) + _extra;

    IF NEW.type IN ('street', 'scheduled') THEN
      _end := COALESCE(NEW.scheduled_at, NEW.created_at) + interval '10 minutes';
      NEW.expires_at := GREATEST(_end, COALESCE(NEW.arrival_deadline, _end));
    ELSIF NEW.expires_at IS NULL THEN
      NEW.expires_at := OLD.expires_at;
    END IF;

    IF NEW.expires_at > _max_expiry THEN
      NEW.expires_at := _max_expiry;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- Expired minyanim stay visible to nobody but are kept 24 h; nobody can join them meanwhile.
CREATE OR REPLACE FUNCTION public.enforce_join_spacing()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _target public.minyanim;
  _clash_start timestamptz;
BEGIN
  SELECT * INTO _target FROM public.minyanim WHERE id = NEW.minyan_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF _target.expires_at <= now() THEN
    RAISE EXCEPTION 'minyan_ended';
  END IF;
  IF _target.type = 'stay' OR _target.creator_id = NEW.user_id THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(m.scheduled_at, m.created_at)
    INTO _clash_start
  FROM public.minyan_participants p
  JOIN public.minyanim m ON m.id = p.minyan_id
  WHERE p.user_id = NEW.user_id
    AND m.id <> NEW.minyan_id
    AND m.type <> 'stay'
    AND m.expires_at > now()
    AND ABS(EXTRACT(EPOCH FROM (
          COALESCE(m.scheduled_at, m.created_at)
          - COALESCE(_target.scheduled_at, _target.created_at)))) < 1800
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'already_joined_nearby_time'
      USING DETAIL = _clash_start::text;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cleanup_expired_minyanim()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  DELETE FROM public.minyanim WHERE expires_at < now() - interval '24 hours';
$function$;

-- Minyanim already running: apply the new end time now (the UPDATE trigger computes it).
UPDATE public.minyanim SET expires_at = expires_at
 WHERE type IN ('street', 'scheduled') AND expires_at > now();
