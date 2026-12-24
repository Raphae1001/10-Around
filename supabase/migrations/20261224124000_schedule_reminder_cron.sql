-- Schedules send_due_minyan_reminders() every minute.
--
-- Apply ONLY after:
--   1. 20261224123000_minyan_reminders.sql is applied, and
--   2. the notify-minyan-reminder Edge Function is deployed
--      (until then _call_edge_function posts to a 404 — harmless, but the
--      claimed reminders would be lost).
--
-- Idempotent: an existing job with the same name is replaced.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'send-minyan-reminders') THEN
    PERFORM cron.unschedule('send-minyan-reminders');
  END IF;
END;
$$;

SELECT cron.schedule(
  'send-minyan-reminders',
  '* * * * *',
  $$SELECT public.send_due_minyan_reminders();$$
);
