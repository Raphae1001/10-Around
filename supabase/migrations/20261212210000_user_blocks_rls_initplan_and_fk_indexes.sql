-- Performance only, same access rules: auth.uid() is evaluated once per query instead of once
-- per row, and the two foreign keys flagged by the Supabase advisor get a covering index.

ALTER POLICY "Users read own blocks" ON public.user_blocks
  USING (blocker_id = (SELECT auth.uid()));
ALTER POLICY "Users create own blocks" ON public.user_blocks
  WITH CHECK (blocker_id = (SELECT auth.uid()));
ALTER POLICY "Users remove own blocks" ON public.user_blocks
  USING (blocker_id = (SELECT auth.uid()));

CREATE INDEX IF NOT EXISTS user_blocks_blocked_id_idx ON public.user_blocks (blocked_id);
CREATE INDEX IF NOT EXISTS content_reports_minyan_id_idx ON public.content_reports (minyan_id);
