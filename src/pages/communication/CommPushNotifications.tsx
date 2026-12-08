import React, { useEffect, useState } from 'react';
import {
  Bell,
  Send,
  Smartphone,
  Users,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Sparkles,
  Globe,
  Apple,
  Calendar,
  Clock,
  Trash2,
  XCircle,
  Play,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../../contexts/NotificationContext';
import { usePatients } from '../../contexts/PatientContext';
import { supabase } from '../../lib/supabase';
import {
  getWebPushCapabilities,
  getWebPushStats,
  processScheduledPushNotifications,
  PushSegment,
  sendWebPushNotification,
  WebPushStats,
} from '../../lib/webPush';
import { cn } from '../../lib/utils';

type TargetMode = 'supporters' | 'sponsors' | 'all' | 'child' | 'user';

interface SupporterOption {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface ScheduledPushItem {
  id: string;
  title: string;
  body: string;
  url: string;
  image: string | null;
  target_mode: TargetMode;
  child_id: string | null;
  target_user_id: string | null;
  scheduled_for: string;
  status: 'pending' | 'sent' | 'failed' | 'cancelled';
  sent_at: string | null;
  sent_count: number;
  failed_count: number;
  error_message: string | null;
  created_at: string;
}

const DESTINATION_OPTIONS = [
  { label: 'Portal — Visão Geral & Feed de Impacto', value: '/portal/dashboard' },
  { label: 'Portal — Crianças & Apadrinhamento', value: '/portal/sponsorship' },
  { label: 'Portal — Projetos', value: '/portal/projects' },
  { label: 'Portal — Fazer Doação', value: '/portal/donations' },
  { label: 'Portal — Blog', value: '/portal/blog' },
];

export function CommPushNotifications() {
  const { user } = useAuth();
  const { patients } = usePatients();
  const {
    requestPermission,
    permission,
    isPushSubscribed,
    requiresIosHomeScreen,
    pushLoading,
  } = useNotification();

  const caps = getWebPushCapabilities();

  const [stats, setStats] = useState<WebPushStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [targetMode, setTargetMode] = useState<TargetMode>('supporters');
  const [selectedChildId, setSelectedChildId] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [supporters, setSupporters] = useState<SupporterOption[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [url, setUrl] = useState('/portal/dashboard');
  const [imageUrl, setImageUrl] = useState('');
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduledFor, setScheduledFor] = useState('');

  const [scheduledItems, setScheduledItems] = useState<ScheduledPushItem[]>([]);
  const [loadingScheduled, setLoadingScheduled] = useState(true);
  const [processingScheduled, setProcessingScheduled] = useState(false);

  const [sending, setSending] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const extractInvokeError = async (err: unknown, fallback: string): Promise<string> => {
    const anyErr = err as { message?: string; context?: Response };
    if (anyErr?.context && typeof anyErr.context.text === 'function') {
      try {
        const raw = await anyErr.context.text();
        try {
          const parsed = JSON.parse(raw);
          if (parsed?.error) return String(parsed.error);
        } catch {
          if (raw) return raw.slice(0, 300);
        }
      } catch {
        // Ignore read errors
      }
    }
    return anyErr?.message || fallback;
  };

  const fetchStats = async () => {
    setLoadingStats(true);
    setStatsError(null);
    try {
      const { data, error } = await getWebPushStats();
      if (error) {
        setStatsError(error.message || 'Não foi possível carregar as estatísticas.');
      } else if (data?.success) {
        setStats(data);
      } else {
        setStatsError('Edge Function send-web-push não respondeu como esperado.');
      }
    } catch (err: unknown) {
      setStatsError(err instanceof Error ? err.message : 'Erro ao consultar estatísticas.');
    } finally {
      setLoadingStats(false);
    }
  };

  const fetchScheduled = async () => {
    setLoadingScheduled(true);
    try {
      const { data } = await supabase
        .from('scheduled_push_notifications')
        .select('*')
        .order('scheduled_for', { ascending: false })
        .limit(50);
      if (data) {
        setScheduledItems(data as ScheduledPushItem[]);
      }
    } finally {
      setLoadingScheduled(false);
    }
  };

  useEffect(() => {
    fetchStats();
    processScheduledPushNotifications()
      .catch(() => {})
      .finally(() => {
        fetchScheduled();
      });
    supabase
      .from('users')
      .select('id, name, email, role')
      .order('name', { ascending: true })
      .then(({ data }) => {
        if (data) {
          setSupporters(
            data.map((u) => ({
              id: u.id,
              name: u.name || u.email || 'Sem nome',
              email: u.email || '',
              role: u.role || 'SPONSOR',
            }))
          );
        }
      });
  }, []);

  const filteredSupporters = supporters.filter((s) => {
    if (!userSearch.trim()) return true;
    const q = userSearch.toLowerCase();
    return s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q);
  });

  const handleSendTestToSelf = async () => {
    if (!user?.id) return;
    setSendingTest(true);
    setFeedback(null);
    try {
      const { data, error } = await sendWebPushNotification({
        title: 'Teste YAH Hope',
        body: 'Suas notificações push estão funcionando perfeitamente neste aparelho!',
        url: '/portal/dashboard',
        tag: 'yah-hope-test',
        userIds: [user.id],
      });

      if (error) {
        const msg = await extractInvokeError(error, 'Erro ao enviar teste.');
        setFeedback({ type: 'error', text: msg });
      } else if (data?.success) {
        if (data.sent > 0) {
          setFeedback({
            type: 'success',
            text: `Notificação de teste enviada para ${data.sent} aparelho(s) seu(s)!`,
          });
        } else {
          setFeedback({
            type: 'error',
            text: 'Nenhum aparelho inscrito encontrado para sua conta. Ative as notificações acima primeiro.',
          });
        }
      } else {
        setFeedback({ type: 'error', text: data?.error || 'Falha ao disparar teste.' });
      }
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro inesperado ao enviar teste.',
      });
    } finally {
      setSendingTest(false);
      fetchStats();
    }
  };

  const handleSendCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    if (targetMode === 'child' && !selectedChildId) {
      setFeedback({ type: 'error', text: 'Selecione a criança para notificar os padrinhos.' });
      return;
    }
    if (targetMode === 'user' && !selectedUserId) {
      setFeedback({ type: 'error', text: 'Selecione o mantenedor para enviar a notificação.' });
      return;
    }
    if (isScheduled && !scheduledFor) {
      setFeedback({ type: 'error', text: 'Escolha a data e hora para programar a notificação.' });
      return;
    }

    setSending(true);
    setFeedback(null);

    try {
      if (isScheduled) {
        const scheduledIso = new Date(scheduledFor).toISOString();
        const { error: insertErr } = await supabase
          .from('scheduled_push_notifications')
          .insert({
            title: title.trim(),
            body: body.trim(),
            url: url.trim() || '/portal/dashboard',
            image: imageUrl.trim() || null,
            target_mode: targetMode,
            child_id: targetMode === 'child' ? selectedChildId : null,
            target_user_id: targetMode === 'user' ? selectedUserId : null,
            scheduled_for: scheduledIso,
            status: 'pending',
            created_by: user?.id || null,
          });

        if (insertErr) {
          setFeedback({ type: 'error', text: `Erro ao agendar: ${insertErr.message}` });
        } else {
          setFeedback({
            type: 'success',
            text: `Notificação programada para ${new Date(scheduledIso).toLocaleString('pt-BR')}!`,
          });
          setTitle('');
          setBody('');
          setImageUrl('');
          setIsScheduled(false);
          setScheduledFor('');
          fetchScheduled();
        }
        return;
      }

      const segment: PushSegment | undefined =
        targetMode === 'child' || targetMode === 'user' ? undefined : targetMode;

      const { data, error } = await sendWebPushNotification({
        title: title.trim(),
        body: body.trim(),
        url: url.trim() || '/portal/dashboard',
        image: imageUrl.trim() || undefined,
        tag: `manual-${Date.now()}`,
        segment,
        childId: targetMode === 'child' ? selectedChildId : undefined,
        userIds: targetMode === 'user' ? [selectedUserId] : undefined,
        broadcast: targetMode === 'all',
      });

      if (error) {
        const msg = await extractInvokeError(error, 'Erro ao enviar notificações.');
        setFeedback({ type: 'error', text: msg });
      } else if (data?.success) {
        setFeedback({
          type: 'success',
          text: `Disparo concluído: ${data.sent} notificação(ões) enviada(s) de ${data.total} aparelho(s) elegível(is).`,
        });
        setTitle('');
        setBody('');
        setImageUrl('');
      } else {
        setFeedback({ type: 'error', text: data?.error || 'Falha no disparo.' });
      }
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro inesperado ao enviar.',
      });
    } finally {
      setSending(false);
      fetchStats();
    }
  };

  const handleProcessDue = async () => {
    setProcessingScheduled(true);
    setFeedback(null);
    try {
      const { data, error } = await processScheduledPushNotifications();
      if (error) {
        const msg = await extractInvokeError(error, 'Erro ao processar agendadas.');
        setFeedback({ type: 'error', text: msg });
      } else if (data?.success) {
        setFeedback({
          type: 'success',
          text:
            data.processed > 0
              ? `${data.processed} notificação(ões) agendada(s) processada(s) (${data.sent} envio(s)).`
              : 'Nenhuma notificação agendada vencida no momento.',
        });
      } else {
        setFeedback({ type: 'error', text: data?.error || 'Falha ao processar agendadas.' });
      }
    } finally {
      setProcessingScheduled(false);
      fetchScheduled();
    }
  };

  const handleSendScheduledNow = async (item: ScheduledPushItem) => {
    setProcessingScheduled(true);
    setFeedback(null);
    try {
      const segment: PushSegment | undefined =
        item.target_mode === 'child' || item.target_mode === 'user' ? undefined : item.target_mode;

      const { data, error } = await sendWebPushNotification({
        title: item.title,
        body: item.body,
        url: item.url || '/portal/dashboard',
        image: item.image || undefined,
        tag: `scheduled-${item.id}`,
        segment,
        childId: item.target_mode === 'child' && item.child_id ? item.child_id : undefined,
        userIds: item.target_mode === 'user' && item.target_user_id ? [item.target_user_id] : undefined,
        broadcast: item.target_mode === 'all',
      });

      if (error) {
        const msg = await extractInvokeError(error, 'Erro ao enviar agora.');
        setFeedback({ type: 'error', text: msg });
        return;
      }

      if (data?.success) {
        await supabase
          .from('scheduled_push_notifications')
          .update({
            status: 'sent',
            sent_at: new Date().toISOString(),
            sent_count: data.sent || 0,
            failed_count: data.failed || 0,
            error_message: null,
          })
          .eq('id', item.id);
        setFeedback({
          type: 'success',
          text: `Notificação enviada agora para ${data.sent} aparelho(s)!`,
        });
      } else {
        setFeedback({ type: 'error', text: data?.error || 'Falha ao enviar agora.' });
      }
    } finally {
      setProcessingScheduled(false);
      fetchScheduled();
      fetchStats();
    }
  };

  const handleCancelScheduled = async (id: string) => {
    await supabase
      .from('scheduled_push_notifications')
      .update({ status: 'cancelled' })
      .eq('id', id);
    fetchScheduled();
  };

  const handleDeleteScheduled = async (id: string) => {
    await supabase.from('scheduled_push_notifications').delete().eq('id', id);
    fetchScheduled();
  };

  const formatTargetLabel = (item: ScheduledPushItem) => {
    if (item.target_mode === 'supporters') return 'Mantenedores e Padrinhos';
    if (item.target_mode === 'sponsors') return 'Padrinhos Ativos';
    if (item.target_mode === 'all') return 'Todos os Inscritos';
    if (item.target_mode === 'child') {
      const child = patients.find((p) => p.id === item.child_id);
      return child ? `Padrinhos de ${child.name}` : 'Padrinhos de Criança';
    }
    if (item.target_mode === 'user') {
      const sup = supporters.find((s) => s.id === item.target_user_id);
      return sup ? sup.name : 'Mantenedor Específico';
    }
    return item.target_mode;
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
            <Bell className="text-[#F49853]" size={26} />
            Notificações Push (App / PWA)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Envie alertas para mantenedores e padrinhos que salvaram o site como app no celular ou computador.
          </p>
        </div>

        <button
          onClick={fetchStats}
          disabled={loadingStats}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-all cursor-pointer disabled:opacity-50 self-start"
        >
          <RefreshCw size={14} className={loadingStats ? 'animate-spin' : ''} />
          Atualizar Status
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={cn(
            'p-4 rounded-2xl border flex items-center gap-3 text-sm font-semibold',
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          )}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle size={18} className="shrink-0 text-rose-600" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Config Warnings */}
      {(!caps.hasVapidKey || (stats && !stats.vapidConfigured) || statsError) && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-1.5">
          <p className="text-xs font-black text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
            <AlertCircle size={15} /> Atenção na configuração
          </p>
          {!caps.hasVapidKey && (
            <p className="text-xs text-amber-800">
              • <code className="font-mono font-bold">VITE_VAPID_PUBLIC_KEY</code> não encontrada no build atual (reinicie o servidor / refaça o deploy após adicionar no <code className="font-mono">.env</code>).
            </p>
          )}
          {stats && !stats.vapidConfigured && (
            <p className="text-xs text-amber-800">
              • <code className="font-mono font-bold">VAPID_PUBLIC_KEY</code> e <code className="font-mono font-bold">VAPID_PRIVATE_KEY</code> ainda não configuradas nos Secrets da Edge Function no Supabase.
            </p>
          )}
          {statsError && (
            <p className="text-xs text-amber-800">• {statsError}</p>
          )}
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-[11px] font-black uppercase tracking-wider">Aparelhos Inscritos</span>
            <Smartphone size={16} />
          </div>
          <p className="text-2xl font-black text-slate-900">
            {loadingStats ? '...' : stats?.totalDevices ?? 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            {loadingStats ? '' : `${stats?.uniqueUsers ?? 0} usuário(s) único(s)`}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-[11px] font-black uppercase tracking-wider">iPhone / iPad PWA</span>
            <Apple size={16} />
          </div>
          <p className="text-2xl font-black text-slate-900">
            {loadingStats ? '...' : stats?.byPlatform.ios ?? 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Salvos na Tela de Início</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-[11px] font-black uppercase tracking-wider">Android PWA</span>
            <Smartphone size={16} />
          </div>
          <p className="text-2xl font-black text-slate-900">
            {loadingStats ? '...' : stats?.byPlatform.android ?? 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Chrome / App instalado</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-[11px] font-black uppercase tracking-wider">Computador / Web</span>
            <Globe size={16} />
          </div>
          <p className="text-2xl font-black text-slate-900">
            {loadingStats ? '...' : stats?.byPlatform.web ?? 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Navegadores desktop</p>
        </div>
      </div>

      {/* Main Grid: Composer + Test/Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Composer */}
        <form
          onSubmit={handleSendCampaign}
          className="lg:col-span-2 bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs space-y-5"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
            <Send size={18} className="text-[#F49853]" />
            <h2 className="text-base font-black text-slate-900">Disparar Nova Notificação</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-1.5">
                Público-Alvo
              </label>
              <select
                value={targetMode}
                onChange={(e) => setTargetMode(e.target.value as TargetMode)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-700 outline-none focus:border-[#F49853]"
              >
                <option value="supporters">Mantenedores e Padrinhos</option>
                <option value="sponsors">Apenas Padrinhos Ativos</option>
                <option value="child">Padrinhos de uma Criança Específica</option>
                <option value="user">Um Mantenedor / Usuário Específico</option>
                <option value="all">Todos os Aparelhos Inscritos (Inclui Equipe)</option>
              </select>
            </div>

            {targetMode === 'child' ? (
              <div>
                <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-1.5">
                  Criança
                </label>
                <select
                  value={selectedChildId}
                  onChange={(e) => setSelectedChildId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-700 outline-none focus:border-[#F49853]"
                >
                  <option value="">Selecione uma criança...</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : targetMode === 'user' ? (
              <div>
                <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-1.5">
                  Mantenedor / Usuário
                </label>
                <input
                  type="text"
                  placeholder="Buscar por nome ou e-mail..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-[#F49853] mb-2"
                />
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-700 outline-none focus:border-[#F49853]"
                >
                  <option value="">Selecione um mantenedor...</option>
                  {filteredSupporters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} {s.email ? `(${s.email})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-1.5">
                  Abrir ao Tocar
                </label>
                <select
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-700 outline-none focus:border-[#F49853]"
                >
                  {DESTINATION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {(targetMode === 'child' || targetMode === 'user') && (
            <div>
              <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-1.5">
                Abrir ao Tocar
              </label>
              <select
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-700 outline-none focus:border-[#F49853]"
              >
                {DESTINATION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-1.5">
              Título *
            </label>
            <input
              type="text"
              required
              maxLength={80}
              placeholder="Ex: Nova foto e atualização da Casa Nutri!"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-bold text-slate-800 outline-none focus:border-[#F49853]"
            />
          </div>

          <div>
            <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-1.5">
              Mensagem *
            </label>
            <textarea
              rows={3}
              required
              maxLength={220}
              placeholder="Escreva uma mensagem curta e clara que aparece na tela bloqueada..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-medium text-slate-700 outline-none focus:border-[#F49853] resize-none"
            />
          </div>

          <div>
            <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-1.5">
              Imagem (URL pública opcional)
            </label>
            <input
              type="url"
              placeholder="https://..."
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-700 outline-none focus:border-[#F49853]"
            />
          </div>

          {/* Agendamento */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isScheduled}
                onChange={(e) => setIsScheduled(e.target.checked)}
                className="w-4 h-4 text-[#F49853] rounded focus:ring-[#F49853] cursor-pointer"
              />
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Calendar size={14} className="text-[#F49853]" />
                Programar envio para data e hora
              </span>
            </label>

            {isScheduled && (
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">
                  Data e Hora do Disparo *
                </label>
                <input
                  type="datetime-local"
                  required={isScheduled}
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-700 outline-none focus:border-[#F49853]"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={sending || !title.trim() || !body.trim() || (isScheduled && !scheduledFor)}
            className="w-full py-3.5 rounded-xl bg-[#F49853] hover:bg-[#e58640] disabled:opacity-50 text-white font-black text-sm flex items-center justify-center gap-2 transition-all shadow-lg shadow-orange-500/20 cursor-pointer"
          >
            {isScheduled ? <Calendar size={16} /> : <Send size={16} />}
            {sending
              ? isScheduled
                ? 'Agendando...'
                : 'Enviando notificações...'
              : isScheduled
                ? 'Programar Notificação Push'
                : 'Enviar Notificação Push Agora'}
          </button>
        </form>

        {/* Right Column: Test on This Device + Preview */}
        <div className="space-y-6">
          {/* Test Card */}
          <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles size={18} className="text-amber-500" />
              <h2 className="text-base font-black text-slate-900">Testar Neste Aparelho</h2>
            </div>

            {requiresIosHomeScreen ? (
              <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 text-xs text-sky-900 leading-relaxed">
                No iPhone/iPad, adicione o site à <strong>Tela de Início</strong> e abra por lá para ativar e testar notificações push.
              </div>
            ) : !isPushSubscribed || permission !== 'granted' ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Este navegador/aparelho ainda não está inscrito para receber notificações push.
                </p>
                <button
                  type="button"
                  onClick={() => requestPermission(user?.id)}
                  disabled={pushLoading || permission === 'denied'}
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-black transition-all cursor-pointer"
                >
                  {permission === 'denied'
                    ? 'Permissão bloqueada no navegador'
                    : pushLoading
                      ? 'Ativando...'
                      : '1. Ativar Notificações Aqui'}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                  Aparelho pronto para receber push!
                </div>
                <button
                  type="button"
                  onClick={handleSendTestToSelf}
                  disabled={sendingTest}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black transition-all cursor-pointer"
                >
                  {sendingTest ? 'Enviando teste...' : 'Enviar Notificação de Teste para Mim'}
                </button>
              </div>
            )}
          </div>

          {/* Mobile Preview */}
          <div className="bg-slate-900 rounded-3xl p-5 text-white space-y-3 shadow-lg">
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-widest">
              <span>Prévia na Tela Bloqueada</span>
              <Users size={13} />
            </div>
            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-3.5 border border-white/15 flex items-start gap-3">
              <img
                src="/icon-192.png"
                alt="YAH Hope"
                className="w-9 h-9 rounded-xl shrink-0 bg-white/10"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-black text-white truncate">
                    {title.trim() || 'YAH Hope'}
                  </p>
                  <span className="text-[10px] text-slate-300 shrink-0">agora</span>
                </div>
                <p className="text-xs text-slate-200 mt-0.5 line-clamp-3 leading-snug">
                  {body.trim() || 'Sua mensagem para os mantenedores e padrinhos aparecerá aqui.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Scheduled Notifications & History */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <Clock size={18} className="text-[#F49853]" />
            <h2 className="text-base font-black text-slate-900">Notificações Programadas & Histórico</h2>
          </div>
          <button
            type="button"
            onClick={handleProcessDue}
            disabled={processingScheduled}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all cursor-pointer disabled:opacity-50 self-start"
          >
            <RefreshCw size={13} className={processingScheduled ? 'animate-spin' : ''} />
            Processar Pendentes Agora
          </button>
        </div>

        {loadingScheduled ? (
          <p className="text-xs text-slate-400 py-6 text-center">Carregando agendamentos...</p>
        ) : scheduledItems.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">
            Nenhuma notificação programada ainda. Marque &quot;Programar envio para data e hora&quot; acima para agendar.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {scheduledItems.map((item) => {
              const statusMap = {
                pending: { label: 'Programada', cls: 'bg-amber-100 text-amber-800' },
                sent: { label: `Enviada (${item.sent_count})`, cls: 'bg-emerald-100 text-emerald-800' },
                cancelled: { label: 'Cancelada', cls: 'bg-slate-100 text-slate-500' },
                failed: { label: 'Falhou', cls: 'bg-rose-100 text-rose-700' },
              }[item.status];

              return (
                <div
                  key={item.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={cn('text-[10px] font-black uppercase px-2 py-0.5 rounded-full', statusMap.cls)}>
                        {statusMap.label}
                      </span>
                      <span className="text-[11px] font-bold text-slate-500">
                        {formatTargetLabel(item)}
                      </span>
                      <span className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Calendar size={11} />
                        {new Date(item.scheduled_for).toLocaleString('pt-BR')}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 truncate">{item.title}</p>
                    <p className="text-xs text-slate-500 line-clamp-1">{item.body}</p>
                    {item.error_message && (
                      <p className="text-[11px] text-rose-600">{item.error_message}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleSendScheduledNow(item)}
                          disabled={processingScheduled}
                          title="Enviar agora"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold cursor-pointer"
                        >
                          <Play size={12} /> Enviar agora
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelScheduled(item.id)}
                          title="Cancelar agendamento"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer"
                        >
                          <XCircle size={12} /> Cancelar
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteScheduled(item.id)}
                      title="Excluir registro"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
