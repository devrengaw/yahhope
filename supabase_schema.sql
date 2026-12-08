-- Supabase SQL Schema for YAHope

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. users
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. children
CREATE TABLE children (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  registration_number TEXT,
  name TEXT NOT NULL,
  birthplace TEXT,
  province TEXT,
  origin TEXT,
  address TEXT,
  city TEXT,
  dob DATE NOT NULL,
  gender TEXT NOT NULL,
  color TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. caregivers
CREATE TABLE caregivers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  child_id UUID REFERENCES children(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  marital_status TEXT,
  education TEXT,
  religion TEXT,
  phone TEXT,
  email TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. social_triage
CREATE TABLE social_triage (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  child_id UUID REFERENCES children(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  filled_by UUID REFERENCES users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 5. dependents
CREATE TABLE dependents (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  social_triage_id UUID REFERENCES social_triage(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  dob DATE,
  weight NUMERIC,
  height NUMERIC,
  muac NUMERIC,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. household_conditions
CREATE TABLE household_conditions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  social_triage_id UUID REFERENCES social_triage(id) ON DELETE CASCADE UNIQUE,
  housing_type TEXT,
  rooms INTEGER,
  dwelling_type TEXT,
  roof TEXT,
  sanitation TEXT,
  sewage TEXT,
  garbage TEXT,
  animals TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 7. socioeconomics
CREATE TABLE socioeconomics (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  social_triage_id UUID REFERENCES social_triage(id) ON DELETE CASCADE UNIQUE,
  monthly_income NUMERIC,
  father_job TEXT,
  mother_job TEXT,
  caregiver_job TEXT,
  observations TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 8. initial_assessments
CREATE TABLE initial_assessments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  child_id UUID REFERENCES children(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  informant TEXT,
  main_complaint TEXT,
  history TEXT,
  current_medications TEXT,
  filled_by UUID REFERENCES users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 9. gestational_history
CREATE TABLE gestational_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  assessment_id UUID REFERENCES initial_assessments(id) ON DELETE CASCADE UNIQUE,
  prenatal_problems TEXT,
  prenatal_consultations INTEGER,
  delivery_type TEXT,
  gestational_age INTEGER,
  apgar_1 INTEGER,
  apgar_5 INTEGER,
  birth_weight NUMERIC,
  birth_height NUMERIC,
  birth_hc NUMERIC,
  birth_tc NUMERIC,
  birth_problems TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 10. feeding_history
CREATE TABLE feeding_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  assessment_id UUID REFERENCES initial_assessments(id) ON DELETE CASCADE UNIQUE,
  breast_milk BOOLEAN,
  exclusive_breast_milk_until TEXT,
  weaning_age TEXT,
  water_tea_intro TEXT,
  cow_milk_intro TEXT,
  salty_mush_intro TEXT,
  juice_intro TEXT,
  soup_intro TEXT,
  other_foods TEXT,
  current_feeding TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 11. clinical_history
CREATE TABLE clinical_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  assessment_id UUID REFERENCES initial_assessments(id) ON DELETE CASCADE UNIQUE,
  supplements TEXT,
  previous_diseases TEXT,
  mother_history TEXT,
  father_history TEXT,
  other_relatives_history TEXT,
  family_malnutrition_history TEXT,
  consanguinity BOOLEAN,
  hereditary_diseases TEXT,
  family_dynamics TEXT,
  immunization TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 12. physical_exam
CREATE TABLE physical_exam (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  assessment_id UUID REFERENCES initial_assessments(id) ON DELETE CASCADE UNIQUE,
  weight NUMERIC,
  height NUMERIC,
  z_score_height_age NUMERIC,
  z_score_weight_height NUMERIC,
  head_circumference NUMERIC,
  muac NUMERIC,
  bmi NUMERIC,
  bmi_gestational NUMERIC,
  bilateral_edema TEXT,
  axillary_temperature NUMERIC,
  clinical_signs JSONB, -- Array of strings
  oral_health TEXT,
  other_findings TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 13. nutritional_evaluation
CREATE TABLE nutritional_evaluation (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  assessment_id UUID REFERENCES initial_assessments(id) ON DELETE CASCADE UNIQUE,
  evaluation JSONB, -- Array of selected options (e.g., 'DAM', 'Anemia')
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 14. treatment_plan
CREATE TABLE treatment_plan (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  assessment_id UUID REFERENCES initial_assessments(id) ON DELETE CASCADE UNIQUE,
  exams JSONB,
  medications TEXT,
  educational_actions JSONB,
  discharge BOOLEAN DEFAULT FALSE,
  return_needed BOOLEAN DEFAULT FALSE,
  referral TEXT,
  return_date DATE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 15. clinical_events (Acompanhamentos, Retornos, Visitas ACS)
CREATE TABLE clinical_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  child_id UUID REFERENCES children(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL, 
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  weight NUMERIC,
  height NUMERIC,
  muac NUMERIC,
  head_circumference NUMERIC,
  bmi NUMERIC,
  z_score_weight_height NUMERIC,
  nutritional_status TEXT,
  notes TEXT,
  prescriptions JSONB,
  professional_id UUID REFERENCES users(id),
  return_date DATE,
  is_discharge BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_clinical_events_child_id ON clinical_events(child_id);
CREATE INDEX idx_clinical_events_date ON clinical_events(date DESC);

-- 16. referrals (Encaminhamentos)
CREATE TABLE referrals (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  child_id UUID REFERENCES children(id) ON DELETE CASCADE,
  
  -- Dados da criança no momento do encaminhamento
  weight_g NUMERIC,
  height_cm NUMERIC,
  z_score_pe NUMERIC,
  
  -- Edema
  has_edema BOOLEAN DEFAULT FALSE,
  edema_location TEXT,
  
  -- Motivo do Encaminhamento
  referral_reason TEXT NOT NULL,
  other_reason TEXT,
  
  -- Metadados
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  professional_id UUID REFERENCES users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_referrals_child_id ON referrals(child_id);
CREATE INDEX idx_referrals_date ON referrals(date DESC);

-- 17. waiting_list (Fila de Espera)
CREATE TABLE waiting_list (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  dob DATE NOT NULL,
  guardian_name TEXT,
  address TEXT,
  contact TEXT,
  weight NUMERIC,
  height NUMERIC,
  notes TEXT,
  status TEXT DEFAULT 'waiting',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 18. inventory_categories (Categorias de Estoque)
CREATE TABLE inventory_categories (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 19. inventory (Estoque)
CREATE TABLE inventory (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  category TEXT NOT NULL, -- Referência ao nome da categoria
  quantity INTEGER NOT NULL DEFAULT 0,
  unit TEXT NOT NULL, -- 'unidades', 'caixas', 'frascos', 'sachês'
  min_quantity INTEGER DEFAULT 0,
  expiration_date DATE,
  purchase_price NUMERIC(10, 2),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 20. inventory_transactions (Entradas e Saídas)
CREATE TABLE inventory_transactions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  item_id UUID REFERENCES inventory(id) ON DELETE CASCADE,
  transaction_type TEXT NOT NULL, -- 'in' (entrada) ou 'out' (retirada)
  quantity INTEGER NOT NULL,
  unit_price NUMERIC(10, 2), -- Valor pago na entrada
  notes TEXT, -- Motivo da retirada ou nota da entrada
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 21. kits (Kits de Entrega)
CREATE TABLE kits (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 22. kit_items (Itens que compõem o kit)
CREATE TABLE kit_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  kit_id UUID REFERENCES kits(id) ON DELETE CASCADE,
  item_id UUID REFERENCES inventory(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 1,
  dosage TEXT,
  UNIQUE(kit_id, item_id)
);

-- 23. Adicionar referência de kit entregue aos eventos clínicos
ALTER TABLE clinical_events ADD COLUMN kit_delivered_id UUID REFERENCES kits(id);

-- 24. sponsorships (Apadrinhamentos)
CREATE TABLE sponsorships (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sponsor_id UUID REFERENCES users(id) ON DELETE CASCADE,
  child_id UUID REFERENCES children(id) ON DELETE CASCADE,
  status TEXT DEFAULT 'active', -- 'active', 'inactive'
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(sponsor_id, child_id)
);

-- 25. notifications (Notificações in-app e push)
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT DEFAULT 'info', -- 'info', 'success', 'warning'
  read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Trigger ou Edge Function para push notifications devem ser configurados no painel do Supabase.

-- 26. campaigns (Campanhas de Arrecadação)
CREATE TABLE campaigns (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,
  description TEXT,
  target_amount NUMERIC(10, 2) NOT NULL,
  current_amount NUMERIC(10, 2) DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 27. campaign_milestones (Estágios da Campanha)
CREATE TABLE campaign_milestones (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  target_amount NUMERIC(10, 2) NOT NULL, -- Valor acumulado necessário para atingir este estágio
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 28. donations (Doações recebidas)
CREATE TABLE donations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE,
  donor_name TEXT NOT NULL,
  donor_email TEXT,
  donor_phone TEXT,
  amount NUMERIC(10, 2) NOT NULL,
  status TEXT DEFAULT 'pending', -- 'pending', 'paid', 'failed'
  payment_method TEXT, -- 'pix', 'credit_card', 'boleto'
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  paid_at TIMESTAMP WITH TIME ZONE
);

-- 29. email_templates (Templates de E-mail para Automação)
CREATE TABLE email_templates (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL UNIQUE, -- e.g., 'donation_thank_you'
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
ALTER TABLE email_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff_Full_Access_Email_Templates" ON email_templates FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 30. email_settings (Configurações Globais de E-mail)
CREATE TABLE email_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  logo_url TEXT,
  primary_color TEXT DEFAULT '#F49853',
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
ALTER TABLE email_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff_Full_Access_Email_Settings" ON email_settings FOR ALL TO authenticated USING (true) WITH CHECK (true);


-- 31. store_products (Catálogo do Marketplace)
CREATE TABLE store_products (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  description TEXT,
  cost_price DECIMAL(10,2) NOT NULL DEFAULT 0,
  sale_price DECIMAL(10,2) NOT NULL DEFAULT 0,
  stock_quantity INTEGER NOT NULL DEFAULT 0,
  image_url TEXT,
  category TEXT,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 32. store_orders (Pedidos do Marketplace)
CREATE TABLE store_orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT,
  shipping_address TEXT,
  total_amount DECIMAL(10,2) NOT NULL,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'shipped', 'delivered', 'cancelled')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 33. store_order_items (Itens de cada pedido)
CREATE TABLE store_order_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id UUID REFERENCES store_orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES store_products(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 34. finance_categories (Categorias Financeiras)
CREATE TABLE IF NOT EXISTS finance_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  color TEXT NOT NULL,
  icon TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 35. finance_transactions (Extrato Financeiro)
CREATE TABLE IF NOT EXISTS finance_transactions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  description TEXT NOT NULL,
  amount NUMERIC(10, 2) NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  category_id TEXT REFERENCES finance_categories(id) ON DELETE SET NULL,
  date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  status TEXT DEFAULT 'completed' CHECK (status IN ('pending', 'completed')),
  account TEXT NOT NULL,
  expense_type TEXT CHECK (expense_type IN ('fixed', 'variable')),
  recurrence TEXT CHECK (recurrence IN ('monthly', 'bimonthly', 'quarterly', 'semiannual', 'yearly', 'none')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 36. organization_settings (Configurações Globais da Organização)
CREATE TABLE IF NOT EXISTS organization_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  name TEXT DEFAULT 'YAH Hope International',
  website TEXT DEFAULT 'https://yahhope.org',
  email TEXT DEFAULT 'contato@yahhope.org',
  phone TEXT DEFAULT '+55 11 99999-9999',
  address TEXT DEFAULT 'Rua da Esperança, 123 - São Paulo, SP',
  timezone TEXT DEFAULT 'America/Sao_Paulo',
  locale TEXT DEFAULT 'pt-BR',
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Inserção segura de categorias padrão (sem apagar ou conflitar com existentes)
INSERT INTO finance_categories (id, name, type, color, icon) VALUES
('cat_donation', 'Doações da Campanha', 'income', 'bg-emerald-100 text-emerald-600', 'Heart'),
('cat_sponsorship', 'Apadrinhamento', 'income', 'bg-teal-100 text-teal-600', 'Users'),
('cat_store', 'Vendas da Loja', 'income', 'bg-indigo-100 text-indigo-600', 'ShoppingBag'),
('cat_salary', 'Pagamento de Pessoal', 'expense', 'bg-rose-100 text-rose-600', 'Briefcase'),
('cat_office', 'Material de Escritório', 'expense', 'bg-orange-100 text-orange-600', 'Paperclip'),
('cat_marketing', 'Marketing e Eventos', 'expense', 'bg-blue-100 text-blue-600', 'Megaphone')
ON CONFLICT (id) DO NOTHING;

-- Inserção segura de configurações padrão
INSERT INTO organization_settings (id, name, website, email, phone, address, timezone, locale)
VALUES ('default', 'YAH Hope International', 'https://yahhope.org', 'contato@yahhope.org', '+55 11 99999-9999', 'Rua da Esperança, 123 - São Paulo, SP', 'America/Sao_Paulo', 'pt-BR')
ON CONFLICT (id) DO NOTHING;

-- Habilitar Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE finance_transactions;
ALTER PUBLICATION supabase_realtime ADD TABLE finance_categories;

-- Adicionar configurações de pagamento nas campanhas (NOVO)
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS accept_pix BOOLEAN DEFAULT true;
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS accept_card BOOLEAN DEFAULT true;

-- Adicionar novos campos para templates de e-mail (Meus Reis style)
ALTER TABLE email_templates ADD COLUMN IF NOT EXISTS preheader TEXT;
ALTER TABLE email_templates ADD COLUMN IF NOT EXISTS heading TEXT;
ALTER TABLE email_templates ADD COLUMN IF NOT EXISTS cta_text TEXT;
ALTER TABLE email_templates ADD COLUMN IF NOT EXISTS cta_url TEXT;
ALTER TABLE email_templates ADD COLUMN IF NOT EXISTS has_cta BOOLEAN DEFAULT true;

-- 36. yah_hope_projects (Projetos Locais)
CREATE TABLE yah_hope_projects (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'planned' CHECK (status IN ('active', 'planned', 'completed')),
  image_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 37. finance_transactions module column
ALTER TABLE finance_transactions ADD COLUMN IF NOT EXISTS module TEXT DEFAULT 'global';

-- 38. nutrition_staff (RH da Nutrição)
CREATE TABLE nutrition_staff (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  cost_aid_amount NUMERIC(10, 2) DEFAULT 0,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

