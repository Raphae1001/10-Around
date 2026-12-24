-- Push reminder 10 minutes before a scheduled minyan the user joined.
--
-- Tracking: minyan_participants.reminder_sent_at (NULL = not sent yet). It
-- lives and dies with the participation row, needs no extra table, and
-- clients cannot touch it (minyan_participants has no UPDATE policy).
--
-- Reminders are deliberately NOT written to push_notification_log: the
-- nearby-minyan push counts every row of that table towards its per-user
-- cap, and a reminder for a minyan you joined must not eat that budget.
--
-- send_due_minyan_reminders() is called every minute by pg_cron (see the
-- separate ..._schedule_reminder_cron.sql migration). It atomically claims
-- due rows (UPDATE ... RETURNING, so overlapping ticks never double-send)
-- and hands one payload per minyan to the notify-minyan-reminder Edge
-- Function through the existing _call_edge_function() (pg_net + Vault key).
--
-- Who gets it: participants (creator included) of a live scheduled minyan
-- starting within the next 10 minutes, who joined at least 10 minutes
-- before the start (someone joining 3 minutes before needs no reminder).

ALTER TABLE public.minyan_participants
  ADD COLUMN IF NOT EXISTS reminder_sent_at timestamptz;

COMMENT ON COLUMN public.minyan_participants.reminder_sent_at IS
  'When the 10-minutes-before push reminder was claimed for this participant (NULL = not yet).';

CREATE INDEX IF NOT EXISTS minyan_participants_reminder_pending_idx
  ON public.minyan_participants (minyan_id)
  WHERE reminder_sent_at IS NULL;

CREATE OR REPLACE FUNCTION public.send_due_minyan_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _r record;
  _count integer := 0;
BEGIN
  FOR _r IN
    WITH claimed AS (
      UPDATE public.minyan_participants p
         SET reminder_sent_at = now()
        FROM public.minyanim m
       WHERE m.id = p.minyan_id
         AND p.reminder_sent_at IS NULL
         AND m.type = 'scheduled'
         AND m.scheduled_at IS NOT NULL
         AND m.expires_at > now()
         AND m.scheduled_at > now()
         AND m.scheduled_at <= now() + interval '10 minutes'
         AND p.joined_at <= m.scheduled_at - interval '10 minutes'
      RETURNING p.minyan_id, p.user_id
    )
    SELECT minyan_id, array_agg(user_id) AS user_ids
      FROM claimed
     GROUP BY minyan_id
  LOOP
    PERFORM public._call_edge_function(
      'notify-minyan-reminder',
      jsonb_build_object('minyan_id', _r.minyan_id, 'user_ids', to_jsonb(_r.user_ids))
    );
    _count := _count + 1;
  END LOOP;
  RETURN _count;
END;
$$;

REVOKE ALL ON FUNCTION public.send_due_minyan_reminders() FROM PUBLIC, anon, authenticated;
