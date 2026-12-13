-- Módulo Produtos: Área de Kits (Distribuição para Mantenedores, Padrinhos e Doadores Esporádicos)
-- Execute este script no SQL Editor do Supabase

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Tabela de Kits cadastrados
CREATE TABLE IF NOT EXISTS public.product_kits (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  description TEXT,
  -- 'mantenedor' = Mantenedores Mensais / Padrinhos
  -- 'esporadico' = Doações Esporádicas
  -- 'ambos' = Todos os perfis
  target_audience TEXT NOT NULL DEFAULT 'ambos' CHECK (target_audience IN ('mantenedor', 'esporadico', 'ambos')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  stock_quantity INTEGER,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- 2. Tabela de Distribuição de Kits por Pessoa (com QR Code único)
CREATE TABLE IF NOT EXISTS public.kit_distributions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  kit_id UUID REFERENCES public.product_kits(id) ON DELETE SET NULL,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  address TEXT,
  is_mantenedor BOOLEAN NOT NULL DEFAULT FALSE,
  is_padrinho BOOLEAN NOT NULL DEFAULT FALSE,
  is_esporadico BOOLEAN NOT NULL DEFAULT FALSE,
  partner_since TIMESTAMP WITH TIME ZONE,
  source TEXT NOT NULL DEFAULT 'system' CHECK (source IN ('system', 'manual')),
  qr_code_token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered')),
  delivered_at TIMESTAMP WITH TIME ZONE,
  delivered_by TEXT,
  delivered_by_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  email_sent_at TIMESTAMP WITH TIME ZONE,
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Índices para performance em consultas e leitura de QR Code
CREATE INDEX IF NOT EXISTS idx_kit_distributions_qr_token ON public.kit_distributions (qr_code_token);
CREATE INDEX IF NOT EXISTS idx_kit_distributions_email ON public.kit_distributions (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_kit_distributions_user_id ON public.kit_distributions (user_id);
CREATE INDEX IF NOT EXISTS idx_kit_distributions_status ON public.kit_distributions (status);
CREATE INDEX IF NOT EXISTS idx_kit_distributions_kit_id ON public.kit_distributions (kit_id);

-- Permissões de acesso na API
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_kits TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.kit_distributions TO authenticated;

-- RLS
ALTER TABLE public.product_kits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kit_distributions ENABLE ROW LEVEL SECURITY;

-- Políticas para product_kits: todos autenticados podem visualizar kits ativos (para o Portal exibir o nome do kit)
-- e administradores/equipe podem gerenciar tudo
DROP POLICY IF EXISTS "Authenticated_Read_Product_Kits" ON public.product_kits;
CREATE POLICY "Authenticated_Read_Product_Kits"
  ON public.product_kits
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Staff_Manage_Product_Kits" ON public.product_kits;
CREATE POLICY "Staff_Manage_Product_Kits"
  ON public.product_kits
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE (u.id = (SELECT auth.uid()) OR LOWER(u.email) = LOWER(COALESCE((SELECT auth.jwt() ->> 'email'), '')))
        AND (
          UPPER(COALESCE(u.role, '')) IN ('ADMIN', 'USER', 'STAFF', 'COORDINATOR', 'VOLUNTEER', 'VOLUNTARIO', 'SOCIAL_WORKER', 'NURSE', 'DOCTOR', 'ACS')
          OR COALESCE(u.permissions::text, '') ILIKE '%products%'
          OR COALESCE(u.permissions::text, '') ILIKE '%kits%'
          OR COALESCE(u.permissions::text, '') ILIKE '%all%'
        )
    )
    OR LOWER(COALESCE((SELECT auth.jwt() ->> 'email'), '')) = 'contato@yahhope.com'
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE (u.id = (SELECT auth.uid()) OR LOWER(u.email) = LOWER(COALESCE((SELECT auth.jwt() ->> 'email'), '')))
        AND (
          UPPER(COALESCE(u.role, '')) IN ('ADMIN', 'USER', 'STAFF', 'COORDINATOR', 'VOLUNTEER', 'VOLUNTARIO', 'SOCIAL_WORKER', 'NURSE', 'DOCTOR', 'ACS')
          OR COALESCE(u.permissions::text, '') ILIKE '%products%'
          OR COALESCE(u.permissions::text, '') ILIKE '%kits%'
          OR COALESCE(u.permissions::text, '') ILIKE '%all%'
        )
    )
    OR LOWER(COALESCE((SELECT auth.jwt() ->> 'email'), '')) = 'contato@yahhope.com'
  );

-- 3. Modelo de E-mail padrão para convite de retirada de Kit (com QR Code e dados do apoiador)
INSERT INTO public.email_templates (
  name,
  subject,
  preheader,
  heading,
  body,
  has_cta,
  cta_text,
  cta_url,
  is_active,
  send_frequency,
  send_day,
  send_time
)
VALUES (
  'kit_pickup_invite',
  'Convite Especial: Retire seu {{kit_nome}} na YAH Hope! 🎁',
  'Apresente o seu QR Code exclusivo para retirar o seu Kit.',
  'Seu {{kit_nome}} está esperando por você!',
  '<p>Olá, <strong>{{nome_doador}}</strong>!</p><p>Queremos agradecer imensamente por caminhar conosco como <strong>{{perfil_apoiador}}</strong> desde <strong>{{parceiro_desde}}</strong>. Sua generosidade transforma vidas todos os dias na YAH Hope.</p><p>Preparamos com muito carinho um <strong>{{kit_nome}}</strong> para você!</p><p>{{kit_descricao}}</p>{{qr_code_html}}<p><strong>Seus dados cadastrados:</strong><br/>Nome: {{nome_doador}}<br/>E-mail: {{email}}<br/>Celular: {{celular}}<br/>Endereço: {{endereco}}</p><p>Para retirar o seu produto, basta apresentar este QR Code (por este e-mail ou acessando o seu perfil no Portal do Apoiador) para a nossa equipe dar baixa no sistema.</p><p>Com gratidão,<br/>Equipe YAH Hope</p>',
  true,
  'Ver meu QR Code no Portal',
  'https://yahhope.com/portal/kits',
  true,
  'manual',
  1,
  '09:00'
)
ON CONFLICT (name) DO NOTHING;

-- Políticas para kit_distributions:
-- 1) Apoiador autenticado pode ver apenas os seus próprios registros (por user_id ou e-mail)
DROP POLICY IF EXISTS "Supporter_Read_Own_Kit_Distributions" ON public.kit_distributions;
CREATE POLICY "Supporter_Read_Own_Kit_Distributions"
  ON public.kit_distributions
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (
      email IS NOT NULL
      AND LOWER(email) = LOWER(COALESCE((SELECT auth.jwt() ->> 'email'), ''))
    )
  );

-- 2) Equipe / Administradores têm acesso total para gerenciar e dar baixa via QR Code
DROP POLICY IF EXISTS "Staff_Manage_Kit_Distributions" ON public.kit_distributions;
CREATE POLICY "Staff_Manage_Kit_Distributions"
  ON public.kit_distributions
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE (u.id = (SELECT auth.uid()) OR LOWER(u.email) = LOWER(COALESCE((SELECT auth.jwt() ->> 'email'), '')))
        AND (
          UPPER(COALESCE(u.role, '')) IN ('ADMIN', 'USER', 'STAFF', 'COORDINATOR', 'VOLUNTEER', 'VOLUNTARIO', 'SOCIAL_WORKER', 'NURSE', 'DOCTOR', 'ACS')
          OR COALESCE(u.permissions::text, '') ILIKE '%products%'
          OR COALESCE(u.permissions::text, '') ILIKE '%kits%'
          OR COALESCE(u.permissions::text, '') ILIKE '%all%'
        )
    )
    OR LOWER(COALESCE((SELECT auth.jwt() ->> 'email'), '')) = 'contato@yahhope.com'
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE (u.id = (SELECT auth.uid()) OR LOWER(u.email) = LOWER(COALESCE((SELECT auth.jwt() ->> 'email'), '')))
        AND (
          UPPER(COALESCE(u.role, '')) IN ('ADMIN', 'USER', 'STAFF', 'COORDINATOR', 'VOLUNTEER', 'VOLUNTARIO', 'SOCIAL_WORKER', 'NURSE', 'DOCTOR', 'ACS')
          OR COALESCE(u.permissions::text, '') ILIKE '%products%'
          OR COALESCE(u.permissions::text, '') ILIKE '%kits%'
          OR COALESCE(u.permissions::text, '') ILIKE '%all%'
        )
    )
    OR LOWER(COALESCE((SELECT auth.jwt() ->> 'email'), '')) = 'contato@yahhope.com'
  );

-- 3. Modelo de E-mail padrão para convite de retirada de Kit (com QR Code e dados do apoiador)
INSERT INTO public.email_templates (
  name,
  subject,
  preheader,
  heading,
  body,
  has_cta,
  cta_text,
  cta_url,
  is_active,
  send_frequency,
  send_day,
  send_time
)
VALUES (
  'kit_pickup_invite',
  'Convite Especial: Retire seu {{kit_nome}} na YAH Hope! 🎁',
  'Apresente o seu QR Code exclusivo para retirar o seu Kit.',
  'Seu {{kit_nome}} está esperando por você!',
  '<p>Olá, <strong>{{nome_doador}}</strong>!</p><p>Queremos agradecer imensamente por caminhar conosco como <strong>{{perfil_apoiador}}</strong> desde <strong>{{parceiro_desde}}</strong>. Sua generosidade transforma vidas todos os dias na YAH Hope.</p><p>Preparamos com muito carinho um <strong>{{kit_nome}}</strong> para você!</p><p>{{kit_descricao}}</p>{{qr_code_html}}<p><strong>Seus dados cadastrados:</strong><br/>Nome: {{nome_doador}}<br/>E-mail: {{email}}<br/>Celular: {{celular}}<br/>Endereço: {{endereco}}</p><p>Para retirar o seu produto, basta apresentar este QR Code (por este e-mail ou acessando o seu perfil no Portal do Apoiador) para a nossa equipe dar baixa no sistema.</p><p>Com gratidão,<br/>Equipe YAH Hope</p>',
  true,
  'Ver meu QR Code no Portal',
  'https://yahhope.com/portal/kits',
  true,
  'manual',
  1,
  '09:00'
)
ON CONFLICT (name) DO NOTHING;
