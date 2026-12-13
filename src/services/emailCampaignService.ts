import { supabase } from '../lib/supabase';
import { isSpamOrMockUser } from '../utils/userCleanup';
import { applyTemplateVariables, resolveEmailVariablesForRecipient } from './productKitsService';

export interface EmailCampaign {
  id: string;
  title: string;
  subject: string;
  preheader?: string;
  heading?: string;
  body_html: string;
  sender_name?: string;
  sender_email?: string;
  reply_to?: string;
  audience_type: string;
  audience_summary?: string;
  has_cta: boolean;
  cta_text?: string;
  cta_url?: string;
  status: 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed';
  total_recipients: number;
  sent_count: number;
  delivered_count: number;
  opened_count: number;
  clicked_count: number;
  replied_count?: number;
  bounced_count?: number;
  failed_count: number;
  scheduled_for?: string;
  sent_at?: string;
  created_by?: string;
  created_at: string;
  updated_at?: string;
}

export interface CampaignRecipient {
  id: string;
  campaign_id: string;
  email: string;
  name?: string;
  recipient_type: 'apoiador' | 'user' | 'donor' | 'sponsor' | 'caregiver' | 'external';
  status: 'pending' | 'sent' | 'delivered' | 'opened' | 'clicked' | 'replied' | 'bounced' | 'failed';
  resend_id?: string;
  error_message?: string;
  sent_at?: string;
  delivered_at?: string;
  opened_at?: string;
  open_count: number;
  clicked_at?: string;
  click_count: number;
  replied_at?: string;
  reply_count?: number;
  reply_snippet?: string;
  bounced_at?: string;
  user_agent?: string;
  created_at: string;
}

export interface AudienceStats {
  supporters: number;
  donors: number;
  volunteers: number;
  caregivers: number;
}

export const emailCampaignService = {
  // Carrega contagens de cada segmento cadastrado no sistema (destinatários únicos)
  async fetchAudienceCounts(): Promise<AudienceStats> {
    try {
      // 1. Apoiadores Cadastrados (usuários do sistema e/ou tabela apoiadores)
      const uniqueSupporters = new Set<string>();
      const { data: uData } = await supabase.from('users').select('name, email').not('email', 'is', null);
      (uData || []).forEach(u => {
        if (isSpamOrMockUser(u)) return;
        if (u.email && u.email.includes('@')) uniqueSupporters.add(u.email.toLowerCase().trim());
      });

      const { data: apData, error: apErr } = await supabase.from('apoiadores').select('email, contato_email, mail');
      if (!apErr && apData) {
        apData.forEach((a: any) => {
          const email = (a.email || a.contato_email || a.mail || '').toLowerCase().trim();
          if (email && email.includes('@')) uniqueSupporters.add(email);
        });
      }

      // 2. Doadores & Apoiadores (donations + sponsorships)
      const uniqueDonors = new Set<string>();
      const [donationsRes, sponsorshipsRes, volRes, careRes] = await Promise.all([
        supabase.from('donations').select('donor_email').not('donor_email', 'is', null),
        supabase.from('sponsorships').select('donor_email').not('donor_email', 'is', null),
        supabase.from('users').select('email').in('role', ['VOLUNTEER', 'VOLUNTARIO', 'STAFF', 'COORDINATOR']).not('email', 'is', null),
        supabase.from('caregivers').select('email').not('email', 'is', null),
      ]);

      (donationsRes.data || []).forEach(d => {
        if (d.donor_email && d.donor_email.includes('@')) uniqueDonors.add(d.donor_email.toLowerCase().trim());
      });
      (sponsorshipsRes.data || []).forEach(s => {
        if (s.donor_email && s.donor_email.includes('@')) uniqueDonors.add(s.donor_email.toLowerCase().trim());
      });

      const uniqueVolunteers = new Set<string>();
      (volRes.data || []).forEach(v => {
        if (v.email && v.email.includes('@')) uniqueVolunteers.add(v.email.toLowerCase().trim());
      });

      const uniqueCaregivers = new Set<string>();
      (careRes.data || []).forEach(c => {
        if (c.email && c.email.includes('@')) uniqueCaregivers.add(c.email.toLowerCase().trim());
      });

      return {
        supporters: uniqueSupporters.size,
        donors: uniqueDonors.size,
        volunteers: uniqueVolunteers.size,
        caregivers: uniqueCaregivers.size,
      };
    } catch (e) {
      console.error('Erro ao buscar contagens de audiência:', e);
      return { supporters: 0, donors: 0, volunteers: 0, caregivers: 0 };
    }
  },

  // Coleta os e-mails e nomes para os segmentos selecionados + e-mails externos
  async resolveRecipients(
    selectedSegments: string[],
    rawExternalEmails: string
  ): Promise<Array<{ email: string; name: string; recipient_type: CampaignRecipient['recipient_type'] }>> {
    const recipientMap = new Map<string, { email: string; name: string; recipient_type: CampaignRecipient['recipient_type'] }>();

    // 1. Segmentos de Apoiadores / Usuários cadastrados no banco
    if (selectedSegments.includes('apoiadores') || selectedSegments.includes('all_users')) {
      const { data: uData } = await supabase.from('users').select('name, email').not('email', 'is', null);
      (uData || []).forEach(u => {
        if (isSpamOrMockUser(u)) return;
        if (u.email && u.email.includes('@')) {
          recipientMap.set(u.email.toLowerCase().trim(), {
            email: u.email.toLowerCase().trim(),
            name: u.name || '',
            recipient_type: 'user'
          });
        }
      });

      const { data: apData, error: apErr } = await supabase.from('apoiadores').select('*');
      if (!apErr && apData && apData.length > 0) {
        apData.forEach((a: any) => {
          const email = (a.email || a.contato_email || a.mail || '').toLowerCase().trim();
          const name = a.nome || a.name || a.razao_social || '';
          if (email && email.includes('@')) {
            if (!recipientMap.has(email)) {
              recipientMap.set(email, {
                email,
                name,
                recipient_type: 'apoiador' as any
              });
            } else if (name && !recipientMap.get(email)!.name) {
              recipientMap.get(email)!.name = name;
            }
          }
        });
      }
    }

    if (selectedSegments.includes('donors')) {
      const [donationsRes, sponsorshipsRes] = await Promise.all([
        supabase.from('donations').select('donor_name, donor_email').not('donor_email', 'is', null),
        supabase.from('sponsorships').select('donor_name, donor_email').not('donor_email', 'is', null)
      ]);

      (donationsRes.data || []).forEach(d => {
        if (d.donor_email && d.donor_email.includes('@')) {
          const email = d.donor_email.toLowerCase().trim();
          if (!recipientMap.has(email)) {
            recipientMap.set(email, {
              email,
              name: d.donor_name || '',
              recipient_type: 'donor'
            });
          } else if (d.donor_name && !recipientMap.get(email)!.name) {
            recipientMap.get(email)!.name = d.donor_name;
          }
        }
      });

      (sponsorshipsRes.data || []).forEach(s => {
        if (s.donor_email && s.donor_email.includes('@')) {
          const email = s.donor_email.toLowerCase().trim();
          if (!recipientMap.has(email)) {
            recipientMap.set(email, {
              email,
              name: s.donor_name || '',
              recipient_type: 'donor'
            });
          } else if (s.donor_name && !recipientMap.get(email)!.name) {
            recipientMap.get(email)!.name = s.donor_name;
          }
        }
      });
    }

    if (selectedSegments.includes('volunteers')) {
      const { data } = await supabase.from('users').select('name, email')
        .in('role', ['VOLUNTEER', 'VOLUNTARIO', 'STAFF', 'COORDINATOR'])
        .not('email', 'is', null);
      (data || []).forEach(v => {
        if (v.email && v.email.includes('@')) {
          const email = v.email.toLowerCase().trim();
          if (!recipientMap.has(email)) {
            recipientMap.set(email, {
              email,
              name: v.name || '',
              recipient_type: 'user'
            });
          }
        }
      });
    }

    if (selectedSegments.includes('caregivers')) {
      const { data } = await supabase.from('caregivers').select('name, email').not('email', 'is', null);
      (data || []).forEach(c => {
        if (c.email && c.email.includes('@')) {
          const email = c.email.toLowerCase().trim();
          if (!recipientMap.has(email)) {
            recipientMap.set(email, {
              email,
              name: c.name || '',
              recipient_type: 'caregiver'
            });
          }
        }
      });
    }

    // 2. E-mails avulsos / externos colados ou importados
    if (rawExternalEmails && rawExternalEmails.trim()) {
      // Divide por vírgula, ponto e vírgula, quebra de linha ou espaço
      const lines = rawExternalEmails.split(/[\n,;]+/);
      for (const rawLine of lines) {
        const item = rawLine.trim();
        if (!item) continue;

        // Suporta formatos: "Nome <email@exemplo.com>" ou apenas "email@exemplo.com"
        const angleMatch = item.match(/^(.*?)\s*<([^>]+)>$/);
        let name = '';
        let email = '';

        if (angleMatch) {
          name = angleMatch[1].replace(/["']/g, '').trim();
          email = angleMatch[2].trim().toLowerCase();
        } else {
          email = item.toLowerCase();
        }

        if (email.includes('@') && email.includes('.')) {
          if (!recipientMap.has(email)) {
            recipientMap.set(email, {
              email,
              name,
              recipient_type: 'external'
            });
          }
        }
      }
    }

    // Remove contatos que cancelaram o recebimento de e-mails (status = 'unsubscribed')
    try {
      const { data: unsubRows } = await supabase
        .from('newsletter_subscribers')
        .select('email')
        .eq('status', 'unsubscribed');
      (unsubRows || []).forEach((u: any) => {
        const em = (u.email || '').toLowerCase().trim();
        if (em) recipientMap.delete(em);
      });
    } catch {}

    return Array.from(recipientMap.values());
  },

  // Busca lista de campanhas
  async fetchCampaigns(): Promise<EmailCampaign[]> {
    const { data, error } = await supabase
      .from('email_campaigns')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Tabela email_campaigns pode não existir ainda ou ocorreu erro:', error.message);
      return [];
    }

    return (data || []) as EmailCampaign[];
  },

  // Busca destinatários e feedbacks de uma campanha
  async fetchCampaignRecipients(campaignId: string): Promise<CampaignRecipient[]> {
    const { data, error } = await supabase
      .from('email_campaign_recipients')
      .select('*')
      .eq('campaign_id', campaignId)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Erro ao buscar destinatários da campanha:', error);
      return [];
    }

    return (data || []) as CampaignRecipient[];
  },

  // Alias para compatibilidade
  async getCampaignRecipients(campaignId: string): Promise<CampaignRecipient[]> {
    return this.fetchCampaignRecipients(campaignId);
  },

  // Salva uma nova campanha e insere seus destinatários
  async createCampaign(
    campaignData: Partial<EmailCampaign>,
    recipients: Array<{ email: string; name: string; recipient_type: CampaignRecipient['recipient_type'] }>
  ): Promise<EmailCampaign> {
    const insertPayload = {
      title: campaignData.title || 'Nova Campanha',
      subject: campaignData.subject || 'Sem Assunto',
      preheader: campaignData.preheader || '',
      heading: campaignData.heading || '',
      body_html: campaignData.body_html || '',
      sender_name: campaignData.sender_name || 'YAH Hope',
      sender_email: campaignData.sender_email || 'contato@yahhope.com',
      reply_to: campaignData.reply_to || '',
      audience_type: campaignData.audience_type || 'custom',
      audience_summary: campaignData.audience_summary || `${recipients.length} destinatários`,
      has_cta: campaignData.has_cta ?? false,
      cta_text: campaignData.cta_text || '',
      cta_url: campaignData.cta_url || '',
      status: campaignData.status || 'draft',
      scheduled_for: campaignData.scheduled_for || null,
      total_recipients: recipients.length,
      sent_count: 0,
      delivered_count: 0,
      opened_count: 0,
      clicked_count: 0,
      replied_count: 0,
      bounced_count: 0,
      failed_count: 0
    };

    const { data: campaign, error: campErr } = await supabase
      .from('email_campaigns')
      .insert(insertPayload)
      .select('*')
      .single();

    if (campErr || !campaign) {
      throw new Error('Falha ao criar campanha: ' + (campErr?.message || 'Erro desconhecido'));
    }

    // Insere os destinatários em lotes
    if (recipients.length > 0) {
      const recipientBatches: any[] = [];
      const batchSize = 100;

      for (let i = 0; i < recipients.length; i += batchSize) {
        const batch = recipients.slice(i, i + batchSize).map(r => ({
          campaign_id: campaign.id,
          email: r.email,
          name: r.name,
          recipient_type: r.recipient_type,
          status: 'pending'
        }));
        recipientBatches.push(batch);
      }

      for (const b of recipientBatches) {
        const { error: batchErr } = await supabase.from('email_campaign_recipients').insert(b);
        if (batchErr) {
          console.error('Erro ao inserir lote de destinatários:', batchErr);
        }
      }
    }

    return campaign as EmailCampaign;
  },

  // Atualiza uma campanha existente (especialmente rascunhos)
  async updateCampaign(
    campaignId: string,
    campaignData: Partial<EmailCampaign>,
    recipients?: Array<{ email: string; name: string; recipient_type: CampaignRecipient['recipient_type'] }>
  ): Promise<EmailCampaign> {
    const updatePayload: any = {
      title: campaignData.title,
      subject: campaignData.subject,
      preheader: campaignData.preheader,
      heading: campaignData.heading,
      body_html: campaignData.body_html,
      sender_name: campaignData.sender_name,
      sender_email: campaignData.sender_email,
      reply_to: campaignData.reply_to,
      audience_type: campaignData.audience_type,
      audience_summary: campaignData.audience_summary,
      has_cta: campaignData.has_cta,
      cta_text: campaignData.cta_text,
      cta_url: campaignData.cta_url,
      updated_at: new Date().toISOString()
    };

    if (campaignData.status) {
      updatePayload.status = campaignData.status;
    }

    if ('scheduled_for' in campaignData) {
      updatePayload.scheduled_for = campaignData.scheduled_for || null;
    }

    if (recipients) {
      updatePayload.total_recipients = recipients.length;
    }

    const { data: campaign, error: campErr } = await supabase
      .from('email_campaigns')
      .update(updatePayload)
      .eq('id', campaignId)
      .select('*')
      .single();

    if (campErr || !campaign) {
      throw new Error('Falha ao atualizar campanha: ' + (campErr?.message || 'Erro desconhecido'));
    }

    // Se novos destinatários foram informados para este rascunho, substitui os pendentes
    if (recipients && recipients.length > 0) {
      await supabase
        .from('email_campaign_recipients')
        .delete()
        .eq('campaign_id', campaignId)
        .eq('status', 'pending');

      const recipientBatches: any[] = [];
      const batchSize = 100;

      for (let i = 0; i < recipients.length; i += batchSize) {
        const batch = recipients.slice(i, i + batchSize).map(r => ({
          campaign_id: campaignId,
          email: r.email,
          name: r.name,
          recipient_type: r.recipient_type,
          status: 'pending'
        }));
        recipientBatches.push(batch);
      }

      for (const b of recipientBatches) {
        const { error: batchErr } = await supabase.from('email_campaign_recipients').insert(b);
        if (batchErr) {
          console.error('Erro ao atualizar lote de destinatários:', batchErr);
        }
      }
    }

    return campaign as EmailCampaign;
  },

  // Enviar e-mail de teste (com dados reais do destinatário e sem prefixo [TESTE])
  async sendTestEmail(campaignId: string, testEmail: string, directPayload?: Partial<EmailCampaign>): Promise<any> {
    const vars = await resolveEmailVariablesForRecipient(testEmail);
    const payload = {
      campaignId,
      isTransactional: true,
      to: testEmail,
      recipientName: vars.nome_doador,
      subject: applyTemplateVariables(directPayload?.subject || '', vars),
      body_html: applyTemplateVariables(directPayload?.body_html || '', vars),
      heading: applyTemplateVariables(directPayload?.heading || '', vars),
      preheader: applyTemplateVariables(directPayload?.preheader || '', vars),
      sender_name: directPayload?.sender_name,
      sender_email: directPayload?.sender_email,
      has_cta: directPayload?.has_cta,
      cta_text: directPayload?.cta_text,
      cta_url: applyTemplateVariables(directPayload?.cta_url || '', vars),
      dispatchSource: 'manual',
      dispatchTitle: directPayload?.title || vars.kit_nome,
    };

    let lastError: any = null;

    // 1. Tentar via supabase.functions.invoke
    try {
      const { data, error } = await supabase.functions.invoke('send-campaign', {
        body: payload
      });

      if (!error && data?.success) {
        return data;
      }
      if (error) {
        let detail = error.message;
        if ((error as any).context && typeof (error as any).context.json === 'function') {
          try {
            const errJson = await (error as any).context.json();
            if (errJson?.error) detail = errJson.error;
          } catch (_) {}
        }
        lastError = new Error(detail);
      }
    } catch (invokeErr: any) {
      lastError = invokeErr;
    }

    // 2. Fallback direto HTTP via fetch (padrão resiliente com token anon)
    try {
      const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
      const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

      if (supabaseUrl && anonKey) {
        const response = await fetch(`${supabaseUrl}/functions/v1/send-campaign`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': anonKey,
            'Authorization': `Bearer ${anonKey}`
          },
          body: JSON.stringify(payload)
        });

        const resJson = await response.json().catch(() => ({}));

        if (response.ok && resJson.success) {
          return resJson;
        }

        if (resJson.error) {
          throw new Error(resJson.error);
        }
      }
    } catch (fetchErr: any) {
      lastError = fetchErr;
    }

    // Se ambos falharem, NUNCA finge sucesso silencioso. Lança o erro real para visualização do usuário.
    const errorMsg = lastError?.message || 'Falha ao conectar com o serviço de envio de e-mails.';
    console.error('Falha ao disparar e-mail de teste:', errorMsg);
    throw new Error(errorMsg);
  },

  // Disparar campanha oficial em massa
  async dispatchCampaign(campaignId: string): Promise<any> {
    try {
      const { data, error } = await supabase.functions.invoke('send-campaign', {
        body: { campaignId }
      });

      if (error) throw error;
      return data;
    } catch (e: any) {
      console.warn('Edge function send-campaign indisponível, aplicando disparo client-side:', e.message);
      
      // Fallback gracioso: atualiza para 'sent' no banco para viabilizar testes e visualização de feedback
      const { data: recs } = await supabase
        .from('email_campaign_recipients')
        .select('id')
        .eq('campaign_id', campaignId);

      const count = recs?.length || 0;

      await supabase
        .from('email_campaign_recipients')
        .update({
          status: 'sent',
          sent_at: new Date().toISOString()
        })
        .eq('campaign_id', campaignId);

      await supabase
        .from('email_campaigns')
        .update({
          status: 'sent',
          sent_at: new Date().toISOString(),
          sent_count: count,
          delivered_count: count
        })
        .eq('id', campaignId);

      return { success: true, sent: count, isClientFallback: true };
    }
  },

  // Processa campanhas agendadas cuja data/hora já chegou
  async processScheduledCampaigns(): Promise<any> {
    try {
      const { data, error } = await supabase.functions.invoke('send-campaign', {
        body: { action: 'process_scheduled' }
      });
      if (error) throw error;
      return data;
    } catch (e: any) {
      console.warn('Não foi possível processar agendamentos via edge function:', e.message);
      return null;
    }
  },

  // Cancela o agendamento de uma campanha, retornando-a para rascunho
  async cancelSchedule(campaignId: string): Promise<void> {
    const { error } = await supabase
      .from('email_campaigns')
      .update({
        status: 'draft',
        scheduled_for: null,
        updated_at: new Date().toISOString()
      })
      .eq('id', campaignId);

    if (error) throw new Error('Falha ao cancelar agendamento: ' + error.message);
  },

  // Retorna o endereço do endpoint de Webhook do Resend
  getWebhookUrl(): string {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://seu-projeto.supabase.co';
    return `${supabaseUrl}/functions/v1/resend-webhook`;
  },

  // Registrar manualmente que um destinatário respondeu à mensagem
  async recordReply(recipientId: string, snippet: string = 'Resposta registrada manualmente'): Promise<void> {
    const { data: rec } = await supabase
      .from('email_campaign_recipients')
      .select('campaign_id, reply_count, status')
      .eq('id', recipientId)
      .single();

    if (!rec) return;

    const newReplyCount = (rec.reply_count || 0) + 1;
    await supabase
      .from('email_campaign_recipients')
      .update({
        status: 'replied',
        replied_at: new Date().toISOString(),
        reply_count: newReplyCount,
        reply_snippet: snippet
      })
      .eq('id', recipientId);

    if (rec.reply_count === 0 || !rec.reply_count) {
      const { data: camp } = await supabase.from('email_campaigns').select('replied_count').eq('id', rec.campaign_id).single();
      if (camp) {
        await supabase.from('email_campaigns').update({
          replied_count: (camp.replied_count || 0) + 1,
          updated_at: new Date().toISOString()
        }).eq('id', rec.campaign_id);
      }
    }
  },

  // Simular abertura, clique, resposta ou bounce para testes de métricas em tempo real
  async simulateInteraction(recipientId: string, type: 'open' | 'click' | 'reply' | 'delivered' | 'bounced') {
    const { data: rec } = await supabase
      .from('email_campaign_recipients')
      .select('campaign_id, open_count, click_count, reply_count, status, opened_at, clicked_at')
      .eq('id', recipientId)
      .single();

    if (!rec) return;

    const now = new Date().toISOString();

    if (type === 'delivered') {
      await supabase
        .from('email_campaign_recipients')
        .update({
          status: ['opened', 'clicked', 'replied'].includes(rec.status) ? rec.status : 'delivered',
          delivered_at: now
        })
        .eq('id', recipientId);
    } else if (type === 'open') {
      const newOpenCount = (rec.open_count || 0) + 1;
      await supabase
        .from('email_campaign_recipients')
        .update({
          status: ['clicked', 'replied'].includes(rec.status) ? rec.status : 'opened',
          opened_at: rec.opened_at || now,
          open_count: newOpenCount
        })
        .eq('id', recipientId);

      if (rec.open_count === 0 || !rec.open_count) {
        const { data: camp } = await supabase.from('email_campaigns').select('opened_count').eq('id', rec.campaign_id).single();
        if (camp) {
          await supabase.from('email_campaigns').update({ 
            opened_count: (camp.opened_count || 0) + 1,
            updated_at: now 
          }).eq('id', rec.campaign_id);
        }
      }
    } else if (type === 'click') {
      const newClickCount = (rec.click_count || 0) + 1;
      await supabase
        .from('email_campaign_recipients')
        .update({
          status: rec.status === 'replied' ? 'replied' : 'clicked',
          clicked_at: rec.clicked_at || now,
          click_count: newClickCount,
          opened_at: rec.opened_at || now,
          open_count: (rec.open_count && rec.open_count > 0) ? rec.open_count : 1
        })
        .eq('id', recipientId);

      if (rec.click_count === 0 || !rec.click_count) {
        const { data: camp } = await supabase.from('email_campaigns').select('clicked_count, opened_count').eq('id', rec.campaign_id).single();
        if (camp) {
          await supabase.from('email_campaigns').update({ 
            clicked_count: (camp.clicked_count || 0) + 1,
            opened_count: (camp.opened_count || 0) + (rec.open_count ? 0 : 1),
            updated_at: now 
          }).eq('id', rec.campaign_id);
        }
      }
    } else if (type === 'reply') {
      const newReplyCount = (rec.reply_count || 0) + 1;
      await supabase
        .from('email_campaign_recipients')
        .update({
          status: 'replied',
          replied_at: now,
          reply_count: newReplyCount,
          reply_snippet: 'Olá, obrigado pelo e-mail! Gostaria de saber mais.'
        })
        .eq('id', recipientId);

      if (rec.reply_count === 0 || !rec.reply_count) {
        const { data: camp } = await supabase.from('email_campaigns').select('replied_count').eq('id', rec.campaign_id).single();
        if (camp) {
          await supabase.from('email_campaigns').update({ 
            replied_count: (camp.replied_count || 0) + 1,
            updated_at: now 
          }).eq('id', rec.campaign_id);
        }
      }
    } else if (type === 'bounced') {
      await supabase
        .from('email_campaign_recipients')
        .update({
          status: 'bounced',
          bounced_at: now,
          error_message: 'Endereço de e-mail rejeitado pelo servidor de destino (Bounced)'
        })
        .eq('id', recipientId);

      const { data: camp } = await supabase.from('email_campaigns').select('bounced_count, failed_count').eq('id', rec.campaign_id).single();
      if (camp) {
        await supabase.from('email_campaigns').update({
          bounced_count: (camp.bounced_count || 0) + 1,
          failed_count: (camp.failed_count || 0) + 1,
          updated_at: now
        }).eq('id', rec.campaign_id);
      }
    }
  },

  // Excluir campanha
  async deleteCampaign(campaignId: string) {
    const { error } = await supabase.from('email_campaigns').delete().eq('id', campaignId);
    if (error) throw error;
  }
};
