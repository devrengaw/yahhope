-- Permite que administradores/equipe (não SPONSOR/USER) atualizem e excluam registros em public.donations e public.sponsorships
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'donations') THEN
    ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "Admin_Atualiza_Doacoes" ON public.donations;
    CREATE POLICY "Admin_Atualiza_Doacoes" ON public.donations
      FOR UPDATE TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.users
          WHERE public.users.id = auth.uid()
            AND public.users.role NOT IN ('SPONSOR', 'USER')
        )
      )
      WITH CHECK (true);

    DROP POLICY IF EXISTS "Admin_Exclui_Doacoes" ON public.donations;
    CREATE POLICY "Admin_Exclui_Doacoes" ON public.donations
      FOR DELETE TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.users
          WHERE public.users.id = auth.uid()
            AND public.users.role NOT IN ('SPONSOR', 'USER')
        )
      );
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'sponsorships') THEN
    ALTER TABLE public.sponsorships ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "Admin_Atualiza_Apadrinhamentos" ON public.sponsorships;
    CREATE POLICY "Admin_Atualiza_Apadrinhamentos" ON public.sponsorships
      FOR UPDATE TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.users
          WHERE public.users.id = auth.uid()
            AND public.users.role NOT IN ('SPONSOR', 'USER')
        )
      )
      WITH CHECK (true);

    DROP POLICY IF EXISTS "Admin_Exclui_Apadrinhamentos" ON public.sponsorships;
    CREATE POLICY "Admin_Exclui_Apadrinhamentos" ON public.sponsorships
      FOR DELETE TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.users
          WHERE public.users.id = auth.uid()
            AND public.users.role NOT IN ('SPONSOR', 'USER')
        )
      );
  END IF;
END $$;
