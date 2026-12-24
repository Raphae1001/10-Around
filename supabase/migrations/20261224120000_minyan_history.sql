-- Persistent per-user participation history.
--
-- minyanim rows (and their participants, by cascade) are deleted by
-- cleanup_expired_minyanim() 24 h after the minyan ends, so v1 stats and
-- "recent participations" only ever see the last day. minyan_history keeps
-- one row per (user, minyan) that survives that deletion:
--   * minyan_id is kept as a plain value (no FK) so it stays after the
--     minyan row is gone;
--   * user_id cascades on account deletion (the history is personal data);
--   * only street and scheduled minyanim are tracked (stays are trip
--     announcements, not prayers);
--   * city only, never the address or coordinates.
--
-- Kept in sync entirely by triggers (SECURITY DEFINER), never written by
-- clients: RLS lets a user read their own rows and nothing else.
--
-- Additive and backward compatible: get_my_stats() keeps its exact return
-- shape and only changes where it counts from.

CREATE TABLE IF NOT EXISTS public.minyan_history (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  minyan_id    uuid,
  kind         public.minyan_type NOT NULL,
  prayer       public.minyan_prayer NOT NULL,
  city         text,
  starts_at    timestamptz NOT NULL,
  ended_at     timestamptz,
  reached      boolean NOT NULL DEFAULT false,
  final_count  integer NOT NULL DEFAULT 0,
  role         text NOT NULL CHECK (role IN ('creator', 'participant')),
  joined_at    timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT minyan_history_user_minyan_key UNIQUE (user_id, minyan_id)
);

COMMENT ON TABLE public.minyan_history IS
  'Per-user participation history that survives minyan deletion. Written only by triggers on minyanim / minyan_participants.';
COMMENT ON COLUMN public.minyan_history.ended_at IS
  'Planned end (minyanim.expires_at) while the minyan exists; frozen when the minyan row is deleted.';
COMMENT ON COLUMN public.minyan_history.reached IS
  'True once the minyan had 10 (present_count >= 10 or an arrival window was opened).';

CREATE INDEX IF NOT EXISTS minyan_history_user_starts_idx
  ON public.minyan_history (user_id, starts_at DESC);
CREATE INDEX IF NOT EXISTS minyan_history_minyan_idx
  ON public.minyan_history (minyan_id);

ALTER TABLE public.minyan_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read their own history" ON public.minyan_history;
CREATE POLICY "Users can read their own history"
  ON public.minyan_history
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

REVOKE ALL ON public.minyan_history FROM anon, authenticated;
GRANT SELECT ON public.minyan_history TO authenticated;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public._minyan_reached(_m public.minyanim)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT COALESCE(_m.present_count, 0) >= 10 OR _m.arrival_deadline IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public._minyan_reached(public.minyanim) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Join / leave
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.minyan_history_on_participant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _m public.minyanim%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO _m FROM public.minyanim WHERE id = NEW.minyan_id;
    IF NOT FOUND OR _m.type = 'stay' THEN
      RETURN NEW;
    END IF;

    INSERT INTO public.minyan_history (
      user_id, minyan_id, kind, prayer, city, starts_at, ended_at,
      reached, final_count, role, joined_at
    )
    VALUES (
      NEW.user_id, _m.id, _m.type, _m.prayer, _m.city,
      COALESCE(_m.scheduled_at, _m.created_at), _m.expires_at,
      public._minyan_reached(_m), COALESCE(_m.present_count, 0),
      CASE WHEN NEW.user_id = _m.creator_id THEN 'creator' ELSE 'participant' END,
      NEW.joined_at
    )
    ON CONFLICT (user_id, minyan_id) DO UPDATE
      SET final_count = EXCLUDED.final_count,
          reached     = minyan_history.reached OR EXCLUDED.reached,
          joined_at   = EXCLUDED.joined_at,
          updated_at  = now();
    RETURN NEW;

  ELSIF TG_OP = 'DELETE' THEN
    -- A real "leave" while the minyan is still upcoming/live removes the
    -- entry (the person did not take part). When the minyan row is gone
    -- (cascade from its deletion — the BEFORE DELETE snapshot already ran)
    -- or has already ended, the entry is kept.
    SELECT * INTO _m FROM public.minyanim WHERE id = OLD.minyan_id;
    IF FOUND AND _m.expires_at > now() THEN
      DELETE FROM public.minyan_history
       WHERE user_id = OLD.user_id AND minyan_id = OLD.minyan_id;
    END IF;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.minyan_history_on_participant() FROM PUBLIC, anon, authenticated;

-- Name sorts after trg_minyan_count so present_count is already refreshed.
DROP TRIGGER IF EXISTS trg_participant_history ON public.minyan_participants;
CREATE TRIGGER trg_participant_history
  AFTER INSERT OR DELETE ON public.minyan_participants
  FOR EACH ROW EXECUTE FUNCTION public.minyan_history_on_participant();

-- ---------------------------------------------------------------------------
-- Status / count / confirmation changes
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.minyan_history_on_minyan_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.type = 'stay' THEN
    RETURN NEW;
  END IF;

  UPDATE public.minyan_history h
     SET prayer      = NEW.prayer,
         city        = NEW.city,
         starts_at   = COALESCE(NEW.scheduled_at, NEW.created_at),
         ended_at    = NEW.expires_at,
         final_count = COALESCE(NEW.present_count, 0),
         reached     = h.reached OR public._minyan_reached(NEW),
         updated_at  = now()
   WHERE h.minyan_id = NEW.id;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.minyan_history_on_minyan_update() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_minyan_history_update ON public.minyanim;
CREATE TRIGGER trg_minyan_history_update
  AFTER UPDATE ON public.minyanim
  FOR EACH ROW
  -- No "UPDATE OF" column list on purpose: enforce_minyan_constraints
  -- rewrites present_count / expires_at in its BEFORE trigger, which a
  -- column list would not see.
  WHEN (
    (OLD.present_count, OLD.confirmed_at, OLD.arrival_deadline, OLD.expires_at,
     OLD.scheduled_at, OLD.prayer, OLD.city)
    IS DISTINCT FROM
    (NEW.present_count, NEW.confirmed_at, NEW.arrival_deadline, NEW.expires_at,
     NEW.scheduled_at, NEW.prayer, NEW.city)
  )
  EXECUTE FUNCTION public.minyan_history_on_minyan_update();

-- ---------------------------------------------------------------------------
-- Final snapshot before the minyan row disappears
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.minyan_history_on_minyan_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.type = 'stay' THEN
    RETURN OLD;
  END IF;

  IF COALESCE(OLD.scheduled_at, OLD.created_at) > now()
     OR (OLD.expires_at > now() AND NOT public._minyan_reached(OLD)) THEN
    -- Cancelled before it started, or called off before its end without
    -- ever reaching 10 (cancel_my_minyan, creator_decide_minyan(false),
    -- creator delete): it never happened, drop it from history.
    DELETE FROM public.minyan_history WHERE minyan_id = OLD.id;
  ELSE
    UPDATE public.minyan_history h
       SET final_count = COALESCE(OLD.present_count, 0),
           reached     = h.reached OR public._minyan_reached(OLD),
           ended_at    = LEAST(OLD.expires_at, now()),
           city        = OLD.city,
           prayer      = OLD.prayer,
           updated_at  = now()
     WHERE h.minyan_id = OLD.id;
  END IF;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.minyan_history_on_minyan_delete() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_minyan_history_delete ON public.minyanim;
CREATE TRIGGER trg_minyan_history_delete
  BEFORE DELETE ON public.minyanim
  FOR EACH ROW EXECUTE FUNCTION public.minyan_history_on_minyan_delete();

-- ---------------------------------------------------------------------------
-- Backfill from what still exists
-- ---------------------------------------------------------------------------

INSERT INTO public.minyan_history (
  user_id, minyan_id, kind, prayer, city, starts_at, ended_at,
  reached, final_count, role, joined_at, created_at
)
SELECT p.user_id, m.id, m.type, m.prayer, m.city,
       COALESCE(m.scheduled_at, m.created_at), m.expires_at,
       public._minyan_reached(m), COALESCE(m.present_count, 0),
       CASE WHEN p.user_id = m.creator_id THEN 'creator' ELSE 'participant' END,
       p.joined_at, p.joined_at
FROM public.minyan_participants p
JOIN public.minyanim m ON m.id = p.minyan_id
WHERE m.type <> 'stay'
ON CONFLICT (user_id, minyan_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Read RPCs
-- ---------------------------------------------------------------------------

-- Past entries only (ended_at <= now()), newest first.
CREATE OR REPLACE FUNCTION public.get_my_history(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS TABLE (
  id uuid,
  minyan_id uuid,
  kind public.minyan_type,
  prayer public.minyan_prayer,
  city text,
  starts_at timestamptz,
  ended_at timestamptz,
  reached boolean,
  final_count integer,
  role text
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT h.id, h.minyan_id, h.kind, h.prayer, h.city, h.starts_at, h.ended_at,
         h.reached, h.final_count, h.role
  FROM public.minyan_history h
  WHERE h.user_id = (SELECT auth.uid())
    AND h.ended_at IS NOT NULL
    AND h.ended_at <= now()
  ORDER BY h.starts_at DESC, h.id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$$;

REVOKE ALL ON FUNCTION public.get_my_history(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_history(integer, integer) TO authenticated;

-- One row. this_month is computed in p_tz (IANA name, falls back to UTC).
CREATE OR REPLACE FUNCTION public.get_my_history_stats(p_tz text DEFAULT 'UTC')
RETURNS TABLE (
  total integer,
  reached integer,
  this_month integer,
  since timestamptz
)
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  _tz text := 'UTC';
  _month_start timestamptz;
BEGIN
  IF p_tz IS NOT NULL AND EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = p_tz) THEN
    _tz := p_tz;
  END IF;
  _month_start := date_trunc('month', now() AT TIME ZONE _tz) AT TIME ZONE _tz;

  RETURN QUERY
  SELECT COUNT(*)::int,
         COUNT(*) FILTER (WHERE h.reached)::int,
         COUNT(*) FILTER (WHERE h.starts_at >= _month_start)::int,
         MIN(h.starts_at)
  FROM public.minyan_history h
  WHERE h.user_id = (SELECT auth.uid())
    AND h.ended_at IS NOT NULL
    AND h.ended_at <= now();
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_history_stats(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_history_stats(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- get_my_stats: same signature and return shape, now counts from history
-- (so it no longer drops everything older than 24 h). Stay participations
-- are still counted in minyanim_count, as before. stars is unchanged.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_my_stats()
RETURNS TABLE(minyanim_count integer, completed_count integer, streak_days integer, stars numeric)
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _yes int;
  _total int;
  _stays int;
BEGIN
  IF _uid IS NULL THEN
    minyanim_count := 0; completed_count := 0; streak_days := 0; stars := 0;
    RETURN NEXT; RETURN;
  END IF;

  SELECT COUNT(*)::int, COUNT(*) FILTER (WHERE h.reached)::int
    INTO minyanim_count, completed_count
    FROM public.minyan_history h
   WHERE h.user_id = _uid;

  SELECT COUNT(*)::int INTO _stays
    FROM public.minyan_participants p
    JOIN public.minyanim m ON m.id = p.minyan_id
   WHERE p.user_id = _uid AND m.type = 'stay';
  minyanim_count := minyanim_count + COALESCE(_stays, 0);

  WITH days AS (
    SELECT (h.joined_at AT TIME ZONE 'UTC')::date AS d
      FROM public.minyan_history h WHERE h.user_id = _uid
    UNION
    SELECT (p.joined_at AT TIME ZONE 'UTC')::date
      FROM public.minyan_participants p WHERE p.user_id = _uid
  ), ranked AS (
    SELECT d, (CURRENT_DATE - d) AS diff,
           ROW_NUMBER() OVER (ORDER BY d DESC) - 1 AS rn
    FROM days
  )
  SELECT COALESCE(COUNT(*), 0) INTO streak_days
    FROM ranked WHERE diff = rn;

  SELECT
    COUNT(*) FILTER (WHERE answer = 'yes'),
    COUNT(*) FILTER (WHERE answer IS NOT NULL)
  INTO _yes, _total
  FROM public.minyan_confirmations WHERE user_id = _uid;

  stars := CASE WHEN _total = 0 THEN 0 ELSE ROUND((_yes::numeric / _total) * 5, 1) END;

  RETURN NEXT;
END;
$$;
