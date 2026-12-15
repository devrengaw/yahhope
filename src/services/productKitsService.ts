import { supabase } from '../lib/supabase';
import { isSpamOrMockUser } from '../utils/userCleanup';

export type KitTargetAudience = 'mantenedor' | 'esporadico' | 'ambos';
export type KitDistributionStatus = 'pending' | 'delivered';
export type KitDistributionSource = 'system' | 'manual';

export interface ProductKit {
  id: string;
  name: string;
  description?: string | null;
  target_audience: KitTargetAudience;
  is_active: boolean;
  stock_quantity?: number | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface KitDistribution {
  id: string;
  kit_id?: string | null;
  user_id?: string | null;
  full_name: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  is_mantenedor: boolean;
  is_padrinho: boolean;
  is_esporadico: boolean;
  partner_since?: string | null;
  source: KitDistributionSource;
  qr_code_token: string;
  status: KitDistributionStatus;
  delivered_at?: string | null;
  delivered_by?: string | null;
  delivered_by_id?: string | null;
  email_sent_at?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
  kit?: ProductKit | null;
}

export function generateQrToken(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let randomPart = '';
  const array = new Uint32Array(8);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(array);
    for (let i = 0; i < 8; i++) {
      randomPart += chars[array[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 8; i++) {
      randomPart += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `YAH-KIT-${randomPart}`;
}

export function extractQrTokenFromScan(rawValue: string): string {
  const trimmed = (rawValue || '').trim();
  if (!trimmed) return '';

  // Se for uma URL contendo ?code=YAH-KIT-... ou /kits/YAH-KIT-...
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      const codeParam = url.searchParams.get('code') || url.searchParams.get('token');
      if (codeParam) return codeParam.trim().toUpperCase();
    }
  } catch {
    // Segue para extração por regex
  }

  const match = trimmed.match(/YAH-KIT-[A-Z0-9]+/i);
  if (match) return match[0].toUpperCase();

  return trimmed.toUpperCase();
}

export function pickDefaultKitForPerson(
  kits: ProductKit[],
  person: { is_mantenedor: boolean; is_padrinho: boolean; is_esporadico: boolean }
): string | null {
  const activeKits = kits.filter((k) => k.is_active);
  if (activeKits.length === 0) return null;

  const isMonthly = person.is_mantenedor || person.is_padrinho;
  if (isMonthly) {
    const mantenedorKit = activeKits.find((k) => k.target_audience === 'mantenedor');
    if (mantenedorKit) return mantenedorKit.id;
  }

  if (person.is_esporadico) {
    const esporadicoKit = activeKits.find((k) => k.target_audience === 'esporadico');
    if (esporadicoKit) return esporadicoKit.id;
  }

  const ambosKit = activeKits.find((k) => k.target_audience === 'ambos');
  return ambosKit ? ambosKit.id : activeKits[0].id;
}

/**
 * Normalizes a phone number and builds a wa.me URL to open a WhatsApp conversation.
 * Defaults to Brazil (+55) when no explicit '+' international prefix is provided.
 */
export function buildWhatsAppUrl(phone?: string | null): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  const fullDigits = trimmed.startsWith('+')
    ? digits
    : digits.startsWith('55') && digits.length >= 12
    ? digits
    : `55${digits}`;

  return `https://wa.me/${fullDigits}`;
}

// ==================== CRUD DE KITS ====================

export async function listProductKits(): Promise<ProductKit[]> {
  const { data, error } = await supabase
    .from('product_kits')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data || []) as ProductKit[];
}

export async function createProductKit(payload: {
  name: string;
  description?: string;
  target_audience: KitTargetAudience;
  is_active?: boolean;
  stock_quantity?: number | null;
  created_by?: string | null;
}): Promise<ProductKit> {
  const { data, error } = await supabase
    .from('product_kits')
    .insert([
      {
        name: payload.name.trim(),
        description: payload.description?.trim() || null,
        target_audience: payload.target_audience,
        is_active: payload.is_active ?? true,
        stock_quantity: payload.stock_quantity ?? null,
        created_by: payload.created_by || null,
      },
    ])
    .select()
    .single();

  if (error) throw error;
  return data as ProductKit;
}

export async function updateProductKit(
  id: string,
  payload: Partial<Pick<ProductKit, 'name' | 'description' | 'target_audience' | 'is_active' | 'stock_quantity'>>
): Promise<ProductKit> {
  const { data, error } = await supabase
    .from('product_kits')
    .update({
      ...payload,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data as ProductKit;
}

export async function deleteProductKit(id: string): Promise<void> {
  const { error } = await supabase.from('product_kits').delete().eq('id', id);
  if (error) throw error;
}

// ==================== DISTRIBUIÇÕES & SINCRONIZAÇÃO ====================

export async function listKitDistributions(): Promise<KitDistribution[]> {
  const { data, error } = await supabase
    .from('kit_distributions')
    .select('*, kit:product_kits(*)')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data || []) as KitDistribution[];
}

export async function listMyKitDistributions(userId?: string, email?: string): Promise<KitDistribution[]> {
  const cleanEmail = (email || '').toLowerCase().trim();
  let query = supabase
    .from('kit_distributions')
    .select('*, kit:product_kits(*)')
    .order('created_at', { ascending: false });

  if (userId && cleanEmail) {
    query = query.or(`user_id.eq.${userId},email.ilike.${cleanEmail}`);
  } else if (userId) {
    query = query.eq('user_id', userId);
  } else if (cleanEmail) {
    query = query.ilike('email', cleanEmail);
  } else {
    return [];
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as KitDistribution[];
}

function minIsoDate(dates: Array<string | null | undefined>): string | null {
  let minTime = Infinity;
  let minIso: string | null = null;
  for (const d of dates) {
    if (!d) continue;
    const t = new Date(d).getTime();
    if (!Number.isNaN(t) && t < minTime) {
      minTime = t;
      minIso = d;
    }
  }
  return minIso;
}

export async function syncSystemSupportersToKits(kits: ProductKit[]): Promise<{
  added: number;
  updated: number;
  totalSystemEligible: number;
}> {
  const [usersRes, sponsorshipsRes, donationsRes, storeOrdersRes, existingRes] = await Promise.all([
    supabase.from('users').select('*'),
    supabase.from('sponsorships').select('*'),
    supabase.from('donations').select('*'),
    supabase.from('store_orders').select('customer_email, customer_name, customer_phone, shipping_address, created_at'),
    supabase.from('kit_distributions').select('*'),
  ]);

  const dbUsers = (usersRes.data || []).filter((u) => !isSpamOrMockUser(u));
  const dbSponsorships = sponsorshipsRes.data || [];
  const dbDonations = donationsRes.data || [];
  const dbStoreOrders = storeOrdersRes.data || [];
  const existingRows = (existingRes.data || []) as KitDistribution[];

  interface AggregatedSupporter {
    key: string;
    user_id: string | null;
    full_name: string;
    email: string | null;
    phone: string | null;
    address: string | null;
    is_mantenedor: boolean;
    is_padrinho: boolean;
    is_esporadico: boolean;
    dates: Array<string | null | undefined>;
  }

  const supportersByEmail = new Map<string, AggregatedSupporter>();
  const usersById = new Map<string, any>();

  dbUsers.forEach((u) => {
    if (u.id) usersById.set(u.id, u);
  });

  const getOrCreate = (
    rawEmail: string | null | undefined,
    fallbackName: string,
    userId?: string | null
  ): AggregatedSupporter | null => {
    const email = (rawEmail || '').toLowerCase().trim();
    const key = email || (userId ? `uid:${userId}` : '');
    if (!key) return null;

    let entry = supportersByEmail.get(key);
    if (!entry) {
      entry = {
        key,
        user_id: userId || null,
        full_name: fallbackName || 'Apoiador YAH Hope',
        email: email || null,
        phone: null,
        address: null,
        is_mantenedor: false,
        is_padrinho: false,
        is_esporadico: false,
        dates: [],
      };
      supportersByEmail.set(key, entry);
    }
    if (!entry.user_id && userId) entry.user_id = userId;
    if (fallbackName && (entry.full_name === 'Apoiador YAH Hope' || fallbackName.length > entry.full_name.length)) {
      entry.full_name = fallbackName;
    }
    return entry;
  };

  // 1. Dados de usuários cadastrados (role MANTENEDOR / SPONSOR)
  dbUsers.forEach((u) => {
    const role = String(u.role || '').toUpperCase();
    const isSponsorRole = role === 'SPONSOR' || role === 'PADRINHO';
    const isMantenedorRole = role === 'MANTENEDOR';
    if (!isSponsorRole && !isMantenedorRole) return;

    const entry = getOrCreate(u.email, u.name || 'Apoiador YAH Hope', u.id);
    if (!entry) return;
    if (isSponsorRole) entry.is_padrinho = true;
    if (isMantenedorRole) entry.is_mantenedor = true;
    if (u.phone && !entry.phone) entry.phone = u.phone;
    if (u.address && !entry.address) entry.address = u.address;
    entry.dates.push(u.created_at);
  });

  // 2. Apadrinhamentos e Mantenedores da tabela sponsorships
  dbSponsorships.forEach((sp) => {
    const st = String(sp.status || 'active').toLowerCase().trim();
    if (st === 'canceled' || st === 'cancelled' || st === 'failed') return;

    const linkedUser = sp.sponsor_id ? usersById.get(sp.sponsor_id) : undefined;
    if (linkedUser && isSpamOrMockUser(linkedUser)) return;

    const email = sp.donor_email || linkedUser?.email;
    const name = sp.donor_name || linkedUser?.name || 'Padrinho YAH Hope';
    const entry = getOrCreate(email, name, linkedUser?.id || sp.sponsor_id);
    if (!entry) return;

    if (sp.child_id) {
      entry.is_padrinho = true;
    } else {
      entry.is_mantenedor = true;
    }

    if (sp.donor_phone && !entry.phone) entry.phone = sp.donor_phone;
    if (linkedUser?.phone && !entry.phone) entry.phone = linkedUser.phone;
    if (sp.donor_address && !entry.address) entry.address = sp.donor_address;
    if (linkedUser?.address && !entry.address) entry.address = linkedUser.address;
    entry.dates.push(sp.created_at, sp.started_at, linkedUser?.created_at);
  });

  // 3. Doações pagas (Mantenedores mensais + Doações esporádicas)
  dbDonations.forEach((d) => {
    const rawStatus = String(d.status || 'paid').toLowerCase().trim();
    const isPaid = rawStatus === 'paid' || rawStatus === 'completed' || rawStatus === 'confirmed' || rawStatus === 'pago';
    if (!isPaid) return;

    const email = d.donor_email || d.email;
    if (!email) return;

    const linkedUser = dbUsers.find((u) => (u.email || '').toLowerCase().trim() === email.toLowerCase().trim());
    if (linkedUser && isSpamOrMockUser(linkedUser)) return;

    const entry = getOrCreate(email, d.donor_name || linkedUser?.name || 'Apoiador YAH Hope', linkedUser?.id);
    if (!entry) return;

    const isSponsorshipDonation = Boolean(
      d.is_sponsorship ||
      d.type === 'sponsorship' ||
      (d.campaign_title && String(d.campaign_title).toLowerCase().includes('apadrinh'))
    );
    const isMonthlyDonation = Boolean(
      d.stripe_subscription_id ||
      d.recurrence === 'monthly' ||
      d.type === 'monthly'
    );

    if (isSponsorshipDonation) {
      entry.is_padrinho = true;
    } else if (isMonthlyDonation) {
      entry.is_mantenedor = true;
    } else {
      entry.is_esporadico = true;
    }

    if (d.donor_phone && !entry.phone) entry.phone = d.donor_phone;
    if (linkedUser?.phone && !entry.phone) entry.phone = linkedUser.phone;
    if ((d.donor_address || d.address) && !entry.address) entry.address = d.donor_address || d.address;
    if (linkedUser?.address && !entry.address) entry.address = linkedUser.address;
    entry.dates.push(d.paid_at, d.created_at, linkedUser?.created_at);
  });

  // 4. Enriquece telefone e endereço a partir de pedidos da loja (store_orders) caso faltem
  dbStoreOrders.forEach((ord) => {
    const email = (ord.customer_email || '').toLowerCase().trim();
    if (!email) return;
    const entry = supportersByEmail.get(email);
    if (!entry) return;
    if (ord.customer_phone && !entry.phone) entry.phone = ord.customer_phone;
    if (ord.shipping_address && !entry.address) entry.address = ord.shipping_address;
  });

  // Enriquece também com dados gerais de users para quem só apareceu via doação
  supportersByEmail.forEach((entry) => {
    if (!entry.email) return;
    const u = dbUsers.find((usr) => (usr.email || '').toLowerCase().trim() === entry.email);
    if (u) {
      if (!entry.user_id) entry.user_id = u.id;
      if (u.phone && !entry.phone) entry.phone = u.phone;
      if (u.address && !entry.address) entry.address = u.address;
      if (u.name && entry.full_name === 'Apoiador YAH Hope') entry.full_name = u.name;
      entry.dates.push(u.created_at);
    }
  });

  const existingByEmail = new Map<string, KitDistribution>();
  const existingByUserId = new Map<string, KitDistribution>();
  existingRows.forEach((row) => {
    if (row.email) existingByEmail.set(row.email.toLowerCase().trim(), row);
    if (row.user_id) existingByUserId.set(row.user_id, row);
  });

  const toInsert: any[] = [];
  const toUpdate: Array<{ id: string; payload: any }> = [];

  supportersByEmail.forEach((sup) => {
    if (!sup.is_mantenedor && !sup.is_padrinho && !sup.is_esporadico) return;

    const partnerSince = minIsoDate(sup.dates);
    const existing = (sup.email ? existingByEmail.get(sup.email) : undefined) || (sup.user_id ? existingByUserId.get(sup.user_id) : undefined);

    if (!existing) {
      const defaultKitId = pickDefaultKitForPerson(kits, sup);
      toInsert.push({
        kit_id: defaultKitId,
        user_id: sup.user_id,
        full_name: sup.full_name,
        email: sup.email,
        phone: sup.phone,
        address: sup.address,
        is_mantenedor: sup.is_mantenedor,
        is_padrinho: sup.is_padrinho,
        is_esporadico: sup.is_esporadico,
        partner_since: partnerSince,
        source: 'system',
        qr_code_token: generateQrToken(),
        status: 'pending',
      });
    } else {
      const updates: any = {};
      if (!existing.user_id && sup.user_id) updates.user_id = sup.user_id;
      if (!existing.phone && sup.phone) updates.phone = sup.phone;
      if (!existing.address && sup.address) updates.address = sup.address;
      if (!existing.partner_since && partnerSince) updates.partner_since = partnerSince;
      if (sup.is_mantenedor && !existing.is_mantenedor) updates.is_mantenedor = true;
      if (sup.is_padrinho && !existing.is_padrinho) updates.is_padrinho = true;
      if (sup.is_esporadico && !existing.is_esporadico) updates.is_esporadico = true;
      if (!existing.kit_id) {
        const defaultKitId = pickDefaultKitForPerson(kits, sup);
        if (defaultKitId) updates.kit_id = defaultKitId;
      }

      if (Object.keys(updates).length > 0) {
        updates.updated_at = new Date().toISOString();
        toUpdate.push({ id: existing.id, payload: updates });
      }
    }
  });

  if (toInsert.length > 0) {
    // Insere em lotes de 100
    for (let i = 0; i < toInsert.length; i += 100) {
      const batch = toInsert.slice(i, i + 100);
      const { error } = await supabase.from('kit_distributions').insert(batch);
      if (error) throw error;
    }
  }

  for (const item of toUpdate) {
    await supabase.from('kit_distributions').update(item.payload).eq('id', item.id);
  }

  return {
    added: toInsert.length,
    updated: toUpdate.length,
    totalSystemEligible: supportersByEmail.size,
  };
}

export async function createManualKitDistribution(payload: {
  full_name: string;
  email?: string;
  phone?: string;
  address?: string;
  is_mantenedor: boolean;
  is_padrinho: boolean;
  is_esporadico: boolean;
  partner_since?: string;
  kit_id?: string | null;
  notes?: string;
}): Promise<KitDistribution> {
  const { data, error } = await supabase
    .from('kit_distributions')
    .insert([
      {
        full_name: payload.full_name.trim(),
        email: payload.email?.trim().toLowerCase() || null,
        phone: payload.phone?.trim() || null,
        address: payload.address?.trim() || null,
        is_mantenedor: payload.is_mantenedor,
        is_padrinho: payload.is_padrinho,
        is_esporadico: payload.is_esporadico,
        partner_since: payload.partner_since ? new Date(payload.partner_since).toISOString() : new Date().toISOString(),
        kit_id: payload.kit_id || null,
        notes: payload.notes?.trim() || null,
        source: 'manual',
        qr_code_token: generateQrToken(),
        status: 'pending',
      },
    ])
    .select('*, kit:product_kits(*)')
    .single();

  if (error) throw error;
  return data as KitDistribution;
}

export async function updateKitDistribution(
  id: string,
  payload: Partial<
    Pick<
      KitDistribution,
      'full_name' | 'email' | 'phone' | 'address' | 'is_mantenedor' | 'is_padrinho' | 'is_esporadico' | 'partner_since' | 'kit_id' | 'notes'
    >
  >
): Promise<KitDistribution> {
  const { data, error } = await supabase
    .from('kit_distributions')
    .update({
      ...payload,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*, kit:product_kits(*)')
    .single();

  if (error) throw error;
  return data as KitDistribution;
}

export async function deleteKitDistribution(id: string): Promise<void> {
  const { error } = await supabase.from('kit_distributions').delete().eq('id', id);
  if (error) throw error;
}

export async function findDistributionByQrToken(rawScan: string): Promise<KitDistribution | null> {
  const token = extractQrTokenFromScan(rawScan);
  if (!token) return null;

  const { data, error } = await supabase
    .from('kit_distributions')
    .select('*, kit:product_kits(*)')
    .eq('qr_code_token', token)
    .maybeSingle();

  if (error) throw error;
  return (data as KitDistribution) || null;
}

export async function markKitAsDelivered(
  id: string,
  deliveredBy: string,
  deliveredById?: string
): Promise<KitDistribution> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('kit_distributions')
    .update({
      status: 'delivered',
      delivered_at: now,
      delivered_by: deliveredBy,
      delivered_by_id: deliveredById || null,
      updated_at: now,
    })
    .eq('id', id)
    .select('*, kit:product_kits(*)')
    .single();

  if (error) throw error;
  return data as KitDistribution;
}

export async function markKitAsPending(id: string): Promise<KitDistribution> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('kit_distributions')
    .update({
      status: 'pending',
      delivered_at: null,
      delivered_by: null,
      delivered_by_id: null,
      updated_at: now,
    })
    .eq('id', id)
    .select('*, kit:product_kits(*)')
    .single();

  if (error) throw error;
  return data as KitDistribution;
}

// ==================== ENVIO DE QR CODE POR E-MAIL ====================

export const DEFAULT_KIT_PICKUP_TEMPLATE = {
  subject: 'Convite Especial: Retire seu {{kit_nome}} na YAH Hope! 🎁',
  preheader: 'Apresente o seu QR Code exclusivo para retirar o seu Kit.',
  heading: 'Seu {{kit_nome}} está esperando por você!',
  body: `<p>Olá, <strong>{{nome_doador}}</strong>!</p>
<p>Queremos agradecer imensamente por caminhar conosco como <strong>{{perfil_apoiador}}</strong> desde <strong>{{parceiro_desde}}</strong>. Sua generosidade transforma vidas todos os dias na YAH Hope.</p>
<p>Preparamos com muito carinho um <strong>{{kit_nome}}</strong> para você!</p>
<p>{{kit_descricao}}</p>
{{qr_code_html}}
<p><strong>Seus dados cadastrados:</strong><br/>Nome: {{nome_doador}}<br/>E-mail: {{email}}<br/>Celular: {{celular}}<br/>Endereço: {{endereco}}</p>
<p>Para retirar o seu produto, basta apresentar este QR Code (por este e-mail ou acessando o seu perfil no Portal do Apoiador) para a nossa equipe dar baixa no sistema.</p>
<p>Com gratidão,<br/>Equipe YAH Hope</p>`,
  has_cta: true,
  cta_text: 'Ver meu QR Code no Portal',
  cta_url: '/portal/kits',
};

export function applyTemplateVariables(text: string, vars: Record<string, string>): string {
  let result = text || '';
  for (const [key, val] of Object.entries(vars)) {
    result = result.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'gi'), val);
  }
  return result;
}

export async function resolveEmailVariablesForRecipient(
  rawEmail: string,
  fallbackName?: string
): Promise<Record<string, string>> {
  const cleanEmail = (rawEmail || '').trim().toLowerCase();
  let fullName = fallbackName || '';
  let phone = '';
  let address = '';
  let partnerSince = '';
  let isMantenedor = false;
  let isPadrinho = false;
  let isEsporadico = false;
  let kitName = '';
  let kitDesc = '';
  let qrToken = '';

  if (cleanEmail) {
    const [{ data: kitRow }, { data: userRow }, { data: spRows }, { data: donRows }] = await Promise.all([
      supabase
        .from('kit_distributions')
        .select('*, kit:product_kits(name, description)')
        .ilike('email', cleanEmail)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('users')
        .select('name, phone, address, role, created_at')
        .ilike('email', cleanEmail)
        .limit(1)
        .maybeSingle(),
      supabase
        .from('sponsorships')
        .select('donor_name, donor_phone, child_id, created_at')
        .ilike('donor_email', cleanEmail)
        .limit(5),
      supabase
        .from('donations')
        .select('donor_name, donor_phone, recurrence, type, is_sponsorship, stripe_subscription_id, paid_at, created_at')
        .ilike('donor_email', cleanEmail)
        .limit(10),
    ]);

    if (kitRow) {
      if (kitRow.full_name) fullName = kitRow.full_name;
      if (kitRow.phone) phone = kitRow.phone;
      if (kitRow.address) address = kitRow.address;
      if (kitRow.partner_since) partnerSince = kitRow.partner_since;
      isMantenedor = Boolean(kitRow.is_mantenedor);
      isPadrinho = Boolean(kitRow.is_padrinho);
      isEsporadico = Boolean(kitRow.is_esporadico);
      qrToken = kitRow.qr_code_token || '';
      const kitObj = Array.isArray(kitRow.kit) ? kitRow.kit[0] : kitRow.kit;
      if (kitObj?.name) kitName = kitObj.name;
      if (kitObj?.description) kitDesc = kitObj.description;
    }

    if (userRow) {
      if (!fullName && userRow.name) fullName = userRow.name;
      if (!phone && userRow.phone) phone = userRow.phone;
      if (!address && userRow.address) address = userRow.address;
      if (!partnerSince && userRow.created_at) partnerSince = userRow.created_at;
      const uRole = String(userRow.role || '').toUpperCase();
      if (uRole === 'SPONSOR' || uRole === 'PADRINHO') isPadrinho = true;
      if (uRole === 'MANTENEDOR') isMantenedor = true;
    }

    if (Array.isArray(spRows)) {
      for (const sp of spRows) {
        if (!fullName && sp.donor_name) fullName = sp.donor_name;
        if (!phone && sp.donor_phone) phone = sp.donor_phone;
        if (!partnerSince && sp.created_at) partnerSince = sp.created_at;
        if (sp.child_id) isPadrinho = true;
        else isMantenedor = true;
      }
    }

    if (Array.isArray(donRows)) {
      for (const d of donRows) {
        if (!fullName && d.donor_name) fullName = d.donor_name;
        if (!phone && d.donor_phone) phone = d.donor_phone;
        const dDate = d.paid_at || d.created_at;
        if (!partnerSince && dDate) partnerSince = dDate;
        if (d.is_sponsorship || d.type === 'sponsorship') isPadrinho = true;
        else if (d.stripe_subscription_id || d.recurrence === 'monthly' || d.type === 'monthly') isMantenedor = true;
        else isEsporadico = true;
      }
    }
  }

  if (!fullName) {
    fullName = cleanEmail ? cleanEmail.split('@')[0] : 'Amigo(a)';
  }

  const roles: string[] = [];
  if (isMantenedor) roles.push('Mantenedora');
  if (isPadrinho) roles.push('Padrinha');
  if (isEsporadico) roles.push('Doador(a) Esporádico(a)');
  const perfilLabel = roles.length > 0 ? roles.join(' • ') : 'Parceiro(a) YAH Hope';

  const partnerSinceFormatted = partnerSince
    ? new Date(partnerSince).toLocaleDateString('pt-BR')
    : 'nossa jornada';

  const finalKitName = kitName || 'Kit Especial YAH Hope';
  const finalQrToken = qrToken || `YAH-KIT-${cleanEmail.slice(0, 4).toUpperCase() || '0000'}`;
  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=12&data=${encodeURIComponent(
    finalQrToken
  )}`;

  const qrCodeHtmlBlock = `
    <div style="margin:24px 0;padding:24px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:16px;text-align:center;">
      <p style="margin:0 0 12px;font-size:13px;font-weight:700;color:#0f172a;text-transform:uppercase;letter-spacing:0.05em;">
        Seu QR Code de Retirada
      </p>
      <img src="${qrImageUrl}" alt="QR Code ${finalQrToken}" width="200" height="200" style="display:block;margin:0 auto;border-radius:12px;background:#ffffff;padding:8px;border:1px solid #cbd5e1;" />
      <p style="margin:14px 0 4px;font-size:12px;color:#64748b;">Código de identificação:</p>
      <p style="margin:0;font-family:monospace;font-size:16px;font-weight:700;color:#0f172a;letter-spacing:0.08em;">
        ${finalQrToken}
      </p>
    </div>
  `;

  return {
    nome: fullName,
    nome_doador: fullName,
    email: cleanEmail || rawEmail || '',
    celular: phone || 'Não informado',
    endereco: address || 'Não informado',
    perfil_apoiador: perfilLabel,
    parceiro_desde: partnerSinceFormatted,
    kit_nome: finalKitName,
    kit_descricao: kitDesc,
    qr_code_token: finalQrToken,
    qr_code_url: qrImageUrl,
    qr_code_html: qrCodeHtmlBlock,
  };
}

export async function sendKitQrCodeEmail(distribution: KitDistribution): Promise<void> {
  const cleanEmail = (distribution.email || '').trim().toLowerCase();
  if (!cleanEmail) {
    throw new Error('Esta pessoa não possui um e-mail cadastrado.');
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    throw new Error('Configuração do Supabase não encontrada.');
  }

  const appOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://yahhope.com';

  // Busca dados complementares do usuário cadastrado no site, caso faltem na distribuição
  let phoneValue = distribution.phone || '';
  let addressValue = distribution.address || '';
  let partnerSinceValue = distribution.partner_since || '';

  if (!phoneValue || !addressValue || !partnerSinceValue) {
    const { data: userRow } = await supabase
      .from('users')
      .select('phone, address, created_at')
      .ilike('email', cleanEmail)
      .maybeSingle();

    if (userRow) {
      if (!phoneValue && userRow.phone) phoneValue = userRow.phone;
      if (!addressValue && userRow.address) addressValue = userRow.address;
      if (!partnerSinceValue && userRow.created_at) partnerSinceValue = userRow.created_at;
    }
  }

  // Busca modelo editável de e-mail em email_templates
  const { data: dbTemplate } = await supabase
    .from('email_templates')
    .select('subject, preheader, heading, body, has_cta, cta_text, cta_url')
    .eq('name', 'kit_pickup_invite')
    .maybeSingle();

  const tpl = {
    subject: dbTemplate?.subject || DEFAULT_KIT_PICKUP_TEMPLATE.subject,
    preheader: dbTemplate?.preheader || DEFAULT_KIT_PICKUP_TEMPLATE.preheader,
    heading: dbTemplate?.heading || DEFAULT_KIT_PICKUP_TEMPLATE.heading,
    body: dbTemplate?.body || DEFAULT_KIT_PICKUP_TEMPLATE.body,
    has_cta: dbTemplate?.has_cta ?? DEFAULT_KIT_PICKUP_TEMPLATE.has_cta,
    cta_text: dbTemplate?.cta_text || DEFAULT_KIT_PICKUP_TEMPLATE.cta_text,
    cta_url: dbTemplate?.cta_url || `${appOrigin}/portal/kits`,
  };

  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=12&data=${encodeURIComponent(
    distribution.qr_code_token
  )}`;

  const qrCodeHtmlBlock = `
    <div style="margin:24px 0;padding:24px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:16px;text-align:center;">
      <p style="margin:0 0 12px;font-size:13px;font-weight:700;color:#0f172a;text-transform:uppercase;letter-spacing:0.05em;">
        Seu QR Code de Retirada
      </p>
      <img src="${qrImageUrl}" alt="QR Code ${distribution.qr_code_token}" width="200" height="200" style="display:block;margin:0 auto;border-radius:12px;background:#ffffff;padding:8px;border:1px solid #cbd5e1;" />
      <p style="margin:14px 0 4px;font-size:12px;color:#64748b;">Código de identificação:</p>
      <p style="margin:0;font-family:monospace;font-size:16px;font-weight:700;color:#0f172a;letter-spacing:0.08em;">
        ${distribution.qr_code_token}
      </p>
    </div>
  `;

  const roles: string[] = [];
  if (distribution.is_mantenedor) roles.push('Mantenedora');
  if (distribution.is_padrinho) roles.push('Padrinha');
  if (distribution.is_esporadico) roles.push('Doador(a) Esporádico(a)');
  const perfilLabel = roles.length > 0 ? roles.join(' • ') : 'Parceiro(a) YAH Hope';

  const partnerSinceFormatted = partnerSinceValue
    ? new Date(partnerSinceValue).toLocaleDateString('pt-BR')
    : 'nossa jornada';

  const kitName = distribution.kit?.name || 'Kit Especial YAH Hope';
  const kitDesc = distribution.kit?.description || '';

  const vars: Record<string, string> = {
    nome_doador: distribution.full_name,
    nome: distribution.full_name,
    email: cleanEmail,
    celular: phoneValue || 'Não informado',
    endereco: addressValue || 'Não informado',
    perfil_apoiador: perfilLabel,
    parceiro_desde: partnerSinceFormatted,
    kit_nome: kitName,
    kit_descricao: kitDesc,
    qr_code_token: distribution.qr_code_token,
    qr_code_url: qrImageUrl,
    qr_code_html: qrCodeHtmlBlock,
  };

  const finalSubject = applyTemplateVariables(tpl.subject, vars);
  const finalPreheader = applyTemplateVariables(tpl.preheader, vars);
  const finalHeading = applyTemplateVariables(tpl.heading, vars);
  let finalBody = applyTemplateVariables(tpl.body, vars);

  // Garante que o QR Code sempre seja exibido caso o usuário tenha removido {{qr_code_html}} ao editar o template
  if (!finalBody.includes(distribution.qr_code_token)) {
    finalBody += qrCodeHtmlBlock;
  }

  const rawCtaUrl = applyTemplateVariables(tpl.cta_url, vars);
  const finalCtaUrl = rawCtaUrl.startsWith('http')
    ? rawCtaUrl
    : `${appOrigin}${rawCtaUrl.startsWith('/') ? '' : '/'}${rawCtaUrl}`;

  const res = await fetch(`${supabaseUrl}/functions/v1/send-campaign`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${anonKey}`,
    },
    body: JSON.stringify({
      isTransactional: true,
      to: cleanEmail,
      recipientName: distribution.full_name,
      subject: finalSubject,
      heading: finalHeading,
      preheader: finalPreheader,
      body_html: finalBody,
      has_cta: tpl.has_cta,
      cta_text: tpl.cta_text,
      cta_url: finalCtaUrl,
      sender_name: 'YAH Hope',
      sender_email: 'contato@yahhope.com',
      dispatchSource: 'manual',
      dispatchTitle: `[Produtos/Kits] Convite Retirada (${distribution.full_name})`,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Falha ao enviar e-mail (${res.status}): ${errText}`);
  }

  await supabase
    .from('kit_distributions')
    .update({
      email_sent_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', distribution.id);
}
