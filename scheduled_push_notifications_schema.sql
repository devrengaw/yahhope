-- Tabela para armazenar notificações Web Push programadas
CREATE TABLE IF NOT EXISTS public.scheduled_push_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '/portal/dashboard',
  image TEXT,
  target_mode TEXT NOT NULL DEFAULT 'supporters', -- 'supporters' | 'sponsors' | 'all' | 'child' | 'user'
  child_id TEXT,
  target_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  scheduled_for TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'sent' | 'failed' | 'cancelled'
  sent_at TIMESTAMPTZ,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scheduled_push_status_time
  ON public.scheduled_push_notifications(status, scheduled_for);

ALTER TABLE public.scheduled_push_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can manage scheduled push notifications" ON public.scheduled_push_notifications;
CREATE POLICY "Staff can manage scheduled push notifications"
  ON public.scheduled_push_notifications
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid())
        AND UPPER(COALESCE(u.role, '')) IN ('ADMIN', 'USER', 'STAFF', 'COORDINATOR')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = (select auth.uid())
        AND UPPER(COALESCE(u.role, '')) IN ('ADMIN', 'USER', 'STAFF', 'COORDINATOR')
    )
  );
