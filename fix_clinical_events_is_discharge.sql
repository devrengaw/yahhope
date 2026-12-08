-- ==============================================================================
-- CORREÇÃO DO ERRO 42703: column clinical_events.is_discharge does not exist
-- Execute no SQL Editor do Supabase (projeto YAH Hope) caso queira manter a coluna no banco.
-- ==============================================================================

ALTER TABLE public.clinical_events
  ADD COLUMN IF NOT EXISTS is_discharge BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE public.clinical_events
SET is_discharge = TRUE
WHERE nutritional_status IN ('Alta', 'Encerrado')
  AND is_discharge = FALSE;
