import React, { useEffect, useMemo, useState } from 'react';
import {
  Package,
  QrCode,
  ScanLine,
  UserPlus,
  RefreshCw,
  Mail,
  CheckCircle2,
  Clock,
  Search,
  Plus,
  Edit2,
  Trash2,
  X,
  RotateCcw,
  Send,
  AlertCircle,
  Phone,
  MapPin,
  Calendar,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  KitDistribution,
  KitTargetAudience,
  ProductKit,
  buildWhatsAppUrl,
  createManualKitDistribution,
  createProductKit,
  deleteKitDistribution,
  deleteProductKit,
  listKitDistributions,
  listProductKits,
  markKitAsDelivered,
  markKitAsPending,
  pickDefaultKitForPerson,
  sendKitQrCodeEmail,
  syncSystemSupportersToKits,
  updateKitDistribution,
  updateProductKit,
} from '../../services/productKitsService';
import { QrCodeDisplay } from '../../components/common/QrCodeDisplay';
import { QrScannerModal } from '../../components/products/QrScannerModal';

const AUDIENCE_LABELS: Record<KitTargetAudience, string> = {
  mantenedor: 'Mantenedores Mensais / Padrinhos',
  esporadico: 'Doações Esporádicas',
  ambos: 'Todos os Perfis',
};

export function ProductKits() {
  const { user } = useAuth();

  const [kits, setKits] = useState<ProductKit[]>([]);
  const [distributions, setDistributions] = useState<KitDistribution[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Filtros
  const [searchTerm, setSearchTerm] = useState('');
  const [profileFilter, setProfileFilter] = useState<'all' | 'mantenedor' | 'padrinho' | 'esporadico' | 'manual'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'delivered'>('all');

  // Modais
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isKitsModalOpen, setIsKitsModalOpen] = useState(false);
  const [isPersonModalOpen, setIsPersonModalOpen] = useState(false);
  const [qrPreviewItem, setQrPreviewItem] = useState<KitDistribution | null>(null);

  // Estado do formulário de Kit
  const [editingKit, setEditingKit] = useState<ProductKit | null>(null);
  const [kitName, setKitName] = useState('');
  const [kitDesc, setKitDesc] = useState('');
  const [kitAudience, setKitAudience] = useState<KitTargetAudience>('mantenedor');
  const [kitStock, setKitStock] = useState<string>('');
  const [savingKit, setSavingKit] = useState(false);

  // Estado do formulário de Pessoa (Manual ou Edição)
  const [editingPerson, setEditingPerson] = useState<KitDistribution | null>(null);
  const [personName, setPersonName] = useState('');
  const [personEmail, setPersonEmail] = useState('');
  const [personPhone, setPersonPhone] = useState('');
  const [personAddress, setPersonAddress] = useState('');
  const [personMantenedor, setPersonMantenedor] = useState(false);
  const [personPadrinho, setPersonPadrinho] = useState(false);
  const [personEsporadico, setPersonEsporadico] = useState(true);
  const [personPartnerSince, setPersonPartnerSince] = useState('');
  const [personKitId, setPersonKitId] = useState('');
  const [personNotes, setPersonNotes] = useState('');
  const [savingPerson, setSavingPerson] = useState(false);

  // Envio de e-mail
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);
  const [bulkSending, setBulkSending] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4500);
  };

  const loadData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [kitsData, distData] = await Promise.all([
        listProductKits(),
        listKitDistributions(),
      ]);
      setKits(kitsData);
      setDistributions(distData);
    } catch (err: any) {
      console.error('Erro ao carregar módulo Produtos/Kits:', err);
      setErrorMsg(
        err?.message ||
          'Não foi possível carregar os dados de Kits. Verifique se o script products_kits_schema.sql foi executado no Supabase.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSyncSystem = async () => {
    setSyncing(true);
    setErrorMsg(null);
    try {
      const res = await syncSystemSupportersToKits(kits);
      await loadData();
      showToast(
        `Sincronização concluída: ${res.added} novo(s) apoiador(es) adicionado(s) e ${res.updated} atualizado(s).`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao sincronizar apoiadores do sistema.');
    } finally {
      setSyncing(false);
    }
  };

  // Stats
  const stats = useMemo(() => {
    const total = distributions.length;
    const delivered = distributions.filter((d) => d.status === 'delivered').length;
    const pending = total - delivered;
    const emailed = distributions.filter((d) => Boolean(d.email_sent_at)).length;
    return { total, delivered, pending, emailed };
  }, [distributions]);

  // Filtered list
  const filteredDistributions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return distributions.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (profileFilter === 'mantenedor' && !item.is_mantenedor) return false;
      if (profileFilter === 'padrinho' && !item.is_padrinho) return false;
      if (profileFilter === 'esporadico' && !item.is_esporadico) return false;
      if (profileFilter === 'manual' && item.source !== 'manual') return false;

      if (!q) return true;
      return (
        item.full_name.toLowerCase().includes(q) ||
        (item.email || '').toLowerCase().includes(q) ||
        (item.phone || '').toLowerCase().includes(q) ||
        (item.address || '').toLowerCase().includes(q) ||
        item.qr_code_token.toLowerCase().includes(q)
      );
    });
  }, [distributions, searchTerm, profileFilter, statusFilter]);

  // Handlers de Kit
  const openCreateKit = () => {
    setEditingKit(null);
    setKitName('');
    setKitDesc('');
    setKitAudience('mantenedor');
    setKitStock('');
  };

  const openEditKit = (kit: ProductKit) => {
    setEditingKit(kit);
    setKitName(kit.name);
    setKitDesc(kit.description || '');
    setKitAudience(kit.target_audience);
    setKitStock(kit.stock_quantity != null ? String(kit.stock_quantity) : '');
  };

  const handleSaveKit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kitName.trim()) return;
    setSavingKit(true);
    try {
      const parsedStock = kitStock.trim() ? Number(kitStock) : null;
      if (editingKit) {
        await updateProductKit(editingKit.id, {
          name: kitName.trim(),
          description: kitDesc.trim() || null,
          target_audience: kitAudience,
          stock_quantity: parsedStock,
        });
        showToast('Kit atualizado com sucesso!');
      } else {
        await createProductKit({
          name: kitName.trim(),
          description: kitDesc.trim(),
          target_audience: kitAudience,
          stock_quantity: parsedStock,
          created_by: user?.id || null,
        });
        showToast('Kit registrado com sucesso!');
      }
      openCreateKit();
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao salvar Kit.');
    } finally {
      setSavingKit(false);
    }
  };

  const handleDeleteKit = async (kit: ProductKit) => {
    if (!window.confirm(`Deseja excluir o kit "${kit.name}"?`)) return;
    try {
      await deleteProductKit(kit.id);
      await loadData();
      showToast('Kit removido.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao excluir Kit.');
    }
  };

  // Handlers de Pessoa
  const openAddPersonModal = () => {
    setEditingPerson(null);
    setPersonName('');
    setPersonEmail('');
    setPersonPhone('');
    setPersonAddress('');
    setPersonMantenedor(false);
    setPersonPadrinho(false);
    setPersonEsporadico(true);
    setPersonPartnerSince(new Date().toISOString().slice(0, 10));
    const defaultId = pickDefaultKitForPerson(kits, {
      is_mantenedor: false,
      is_padrinho: false,
      is_esporadico: true,
    });
    setPersonKitId(defaultId || '');
    setPersonNotes('');
    setIsPersonModalOpen(true);
  };

  const openEditPersonModal = (item: KitDistribution) => {
    setEditingPerson(item);
    setPersonName(item.full_name);
    setPersonEmail(item.email || '');
    setPersonPhone(item.phone || '');
    setPersonAddress(item.address || '');
    setPersonMantenedor(item.is_mantenedor);
    setPersonPadrinho(item.is_padrinho);
    setPersonEsporadico(item.is_esporadico);
    setPersonPartnerSince(item.partner_since ? item.partner_since.slice(0, 10) : '');
    setPersonKitId(item.kit_id || '');
    setPersonNotes(item.notes || '');
    setIsPersonModalOpen(true);
  };

  const handleSavePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!personName.trim()) return;
    setSavingPerson(true);
    try {
      if (editingPerson) {
        await updateKitDistribution(editingPerson.id, {
          full_name: personName.trim(),
          email: personEmail.trim().toLowerCase() || null,
          phone: personPhone.trim() || null,
          address: personAddress.trim() || null,
          is_mantenedor: personMantenedor,
          is_padrinho: personPadrinho,
          is_esporadico: personEsporadico,
          partner_since: personPartnerSince ? new Date(personPartnerSince).toISOString() : null,
          kit_id: personKitId || null,
          notes: personNotes.trim() || null,
        });
        showToast('Dados atualizados com sucesso!');
      } else {
        await createManualKitDistribution({
          full_name: personName.trim(),
          email: personEmail,
          phone: personPhone,
          address: personAddress,
          is_mantenedor: personMantenedor,
          is_padrinho: personPadrinho,
          is_esporadico: personEsporadico,
          partner_since: personPartnerSince || undefined,
          kit_id: personKitId || null,
          notes: personNotes,
        });
        showToast('Pessoa adicionada e QR Code gerado com sucesso!');
      }
      setIsPersonModalOpen(false);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao salvar pessoa.');
    } finally {
      setSavingPerson(false);
    }
  };

  const handleChangeAssignedKit = async (item: KitDistribution, newKitId: string) => {
    try {
      const updated = await updateKitDistribution(item.id, { kit_id: newKitId || null });
      setDistributions((prev) => prev.map((d) => (d.id === item.id ? updated : d)));
      showToast(`Kit atualizado para ${item.full_name}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao atualizar kit atribuído.');
    }
  };

  const handleToggleDelivery = async (item: KitDistribution) => {
    try {
      if (item.status === 'delivered') {
        if (!window.confirm(`Reverter baixa de ${item.full_name} para Pendente?`)) return;
        const updated = await markKitAsPending(item.id);
        setDistributions((prev) => prev.map((d) => (d.id === item.id ? updated : d)));
        showToast(`Status revertido para Pendente (${item.full_name}).`);
      } else {
        const updated = await markKitAsDelivered(item.id, user?.name || 'Administrador', user?.id);
        setDistributions((prev) => prev.map((d) => (d.id === item.id ? updated : d)));
        showToast(`Baixa confirmada para ${item.full_name}!`);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao atualizar status de entrega.');
    }
  };

  const handleDeletePerson = async (item: KitDistribution) => {
    if (!window.confirm(`Remover "${item.full_name}" da lista de distribuição de Kits?`)) return;
    try {
      await deleteKitDistribution(item.id);
      setDistributions((prev) => prev.filter((d) => d.id !== item.id));
      showToast('Registro removido.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao remover registro.');
    }
  };

  const handleSendEmail = async (item: KitDistribution) => {
    setSendingEmailId(item.id);
    try {
      await sendKitQrCodeEmail(item);
      setDistributions((prev) =>
        prev.map((d) =>
          d.id === item.id ? { ...d, email_sent_at: new Date().toISOString() } : d
        )
      );
      showToast(`QR Code enviado por e-mail para ${item.email}!`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao enviar e-mail com QR Code.');
    } finally {
      setSendingEmailId(null);
    }
  };

  const handleBulkSendEmails = async () => {
    const targets = filteredDistributions.filter(
      (d) => d.status === 'pending' && Boolean(d.email) && !d.email_sent_at
    );
    if (targets.length === 0) {
      showToast('Não há pessoas pendentes com e-mail não enviado no filtro atual.');
      return;
    }
    if (
      !window.confirm(
        `Enviar QR Code por e-mail para ${targets.length} pessoa(s) pendente(s) que ainda não receberam?`
      )
    ) {
      return;
    }

    setBulkSending(true);
    let sentCount = 0;
    for (const item of targets) {
      try {
        await sendKitQrCodeEmail(item);
        sentCount++;
      } catch (err) {
        console.warn(`Falha ao enviar para ${item.email}:`, err);
      }
    }
    await loadData();
    setBulkSending(false);
    showToast(`${sentCount} de ${targets.length} e-mail(s) enviados com sucesso.`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-teal-600 text-white flex items-center justify-center shadow-sm">
              <Package size={20} />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                Produtos — Distribuição de Kits
              </h1>
              <p className="text-sm text-slate-500">
                Gerencie Kits para Mantenedores, Padrinhos e Doadores Esporádicos, envie QR Codes e faça a baixa na entrega.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setIsScannerOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
          >
            <ScanLine size={18} />
            Ler QR Code (Dar Baixa)
          </button>

          <button
            onClick={() => {
              openCreateKit();
              setIsKitsModalOpen(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Package size={17} className="text-teal-600" />
            Registrar / Gerenciar Kits
          </button>

          <button
            onClick={handleSyncSystem}
            disabled={syncing}
            className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-700 border border-slate-200 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
          >
            <RefreshCw size={16} className={syncing ? 'animate-spin text-teal-600' : 'text-slate-500'} />
            {syncing ? 'Sincronizando...' : 'Puxar Base do Sistema'}
          </button>

          <button
            onClick={openAddPersonModal}
            className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
          >
            <UserPlus size={17} />
            Adicionar Pessoa
          </button>
        </div>
      </div>

      {/* Feedbacks */}
      {toastMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
            <span>{toastMsg}</span>
          </div>
          <button onClick={() => setToastMsg(null)} className="text-emerald-600 hover:text-emerald-900 cursor-pointer">
            <X size={16} />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-rose-600 hover:text-rose-900 cursor-pointer">
            <X size={16} />
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total na Lista</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{stats.total}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xs font-semibold text-amber-600 uppercase tracking-wider">Pendentes</div>
          <div className="text-2xl font-bold text-amber-600 mt-1">{stats.pending}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xs font-semibold text-emerald-600 uppercase tracking-wider">Kits Entregues</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{stats.delivered}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="text-xs font-semibold text-indigo-600 uppercase tracking-wider">QR Codes Enviados</div>
          <div className="text-2xl font-bold text-indigo-600 mt-1">{stats.emailed}</div>
        </div>
      </div>

      {/* Kits Configurados Resumo */}
      {kits.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              Kits Registrados ({kits.length})
            </h2>
            <button
              onClick={() => {
                openCreateKit();
                setIsKitsModalOpen(true);
              }}
              className="text-xs font-semibold text-teal-600 hover:text-teal-700 cursor-pointer"
            >
              Configurar Kits →
            </button>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {kits.map((k) => (
              <div
                key={k.id}
                className={`px-3.5 py-2 rounded-xl border text-xs flex items-center gap-2 ${
                  k.is_active
                    ? 'bg-slate-50 border-slate-200 text-slate-800'
                    : 'bg-slate-100/60 border-slate-200/60 text-slate-400 line-through'
                }`}
              >
                <Package size={14} className="text-teal-600 shrink-0" />
                <span className="font-bold">{k.name}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-100 text-teal-800">
                  {AUDIENCE_LABELS[k.target_audience]}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filtros e Ação em Lote */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <div className="flex flex-col sm:flex-row gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por nome, e-mail, celular, endereço ou código QR..."
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
            />
          </div>

          <select
            value={profileFilter}
            onChange={(e) => setProfileFilter(e.target.value as any)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30"
          >
            <option value="all">Todos os Perfis</option>
            <option value="mantenedor">Mantenedora</option>
            <option value="padrinho">Padrinha</option>
            <option value="esporadico">Doação Esporádica</option>
            <option value="manual">Adição Manual (Fora da Stripe)</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30"
          >
            <option value="all">Todos os Status</option>
            <option value="pending">Pendente</option>
            <option value="delivered">Entregue</option>
          </select>
        </div>

        <button
          onClick={handleBulkSendEmails}
          disabled={bulkSending}
          className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
        >
          <Send size={14} />
          {bulkSending ? 'Enviando e-mails...' : 'Enviar QR por E-mail (Pendentes)'}
        </button>
      </div>

      {/* Tabela de Pessoas */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400 text-sm">Carregando lista de Kits...</div>
        ) : filteredDistributions.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Package size={36} className="mx-auto text-slate-300" />
            <div className="text-slate-600 font-semibold">Nenhuma pessoa encontrada na lista de Kits</div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Clique em <strong>"Puxar Base do Sistema"</strong> para importar Mantenedores, Padrinhos e Doadores Esporádicos automaticamente, ou adicione manualmente.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4">Apoiador / Contato</th>
                  <th className="py-3.5 px-4">Endereço</th>
                  <th className="py-3.5 px-4">Perfil & Parceiro Desde</th>
                  <th className="py-3.5 px-4">Kit Atribuído</th>
                  <th className="py-3.5 px-4">QR Code & E-mail</th>
                  <th className="py-3.5 px-4">Status / Baixa</th>
                  <th className="py-3.5 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredDistributions.map((item) => {
                  const whatsappUrl = buildWhatsAppUrl(item.phone);
                  return (
                  <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                    {/* Nome, Email, Celular */}
                    <td className="py-3.5 px-4 align-top">
                      <div className="font-bold text-slate-900">{item.full_name}</div>
                      {item.email && (
                        <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                          <Mail size={12} className="text-slate-400 shrink-0" />
                          <a
                            href={`mailto:${item.email}`}
                            className="hover:text-blue-600 hover:underline transition-colors"
                            title="Enviar e-mail"
                          >
                            {item.email}
                          </a>
                        </div>
                      )}
                      {item.phone && (
                        <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                          <Phone size={12} className="text-slate-400 shrink-0" />
                          {whatsappUrl ? (
                            <a
                              href={whatsappUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:text-emerald-600 hover:underline transition-colors"
                              title="Abrir conversa no WhatsApp"
                            >
                              {item.phone}
                            </a>
                          ) : (
                            <span>{item.phone}</span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Endereço */}
                    <td className="py-3.5 px-4 align-top max-w-[220px]">
                      {item.address ? (
                        <div className="text-xs text-slate-600 flex items-start gap-1">
                          <MapPin size={12} className="text-slate-400 shrink-0 mt-0.5" />
                          <span>{item.address}</span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 italic">Não informado</span>
                      )}
                    </td>

                    {/* Perfil & Desde Quando */}
                    <td className="py-3.5 px-4 align-top">
                      <div className="flex flex-wrap gap-1">
                        {item.is_mantenedor && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-100 text-indigo-700">
                            Mantenedora
                          </span>
                        )}
                        {item.is_padrinho && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-700">
                            Padrinha
                          </span>
                        )}
                        {item.is_esporadico && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                            Esporádica
                          </span>
                        )}
                        {item.source === 'manual' && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200 text-slate-700">
                            Manual
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-1.5">
                        <Calendar size={11} className="text-slate-400" />
                        <span>
                          Desde:{' '}
                          {item.partner_since
                            ? new Date(item.partner_since).toLocaleDateString('pt-BR')
                            : '-'}
                        </span>
                      </div>
                    </td>

                    {/* Kit Atribuído */}
                    <td className="py-3.5 px-4 align-top">
                      <select
                        value={item.kit_id || ''}
                        onChange={(e) => handleChangeAssignedKit(item, e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-700 max-w-[190px] focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                      >
                        <option value="">Selecionar Kit...</option>
                        {kits.map((k) => (
                          <option key={k.id} value={k.id}>
                            {k.name}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* QR Code & Email */}
                    <td className="py-3.5 px-4 align-top">
                      <div className="flex flex-col gap-1.5 items-start">
                        <button
                          onClick={() => setQrPreviewItem(item)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-mono font-semibold transition-colors cursor-pointer"
                        >
                          <QrCode size={14} className="text-teal-600" />
                          {item.qr_code_token}
                        </button>

                        {item.email && (
                          <button
                            onClick={() => handleSendEmail(item)}
                            disabled={sendingEmailId === item.id}
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                              item.email_sent_at
                                ? 'text-emerald-700 hover:text-emerald-800'
                                : 'text-indigo-600 hover:text-indigo-700'
                            }`}
                          >
                            <Send size={11} />
                            {sendingEmailId === item.id
                              ? 'Enviando...'
                              : item.email_sent_at
                              ? `Reenviar (${new Date(item.email_sent_at).toLocaleDateString('pt-BR')})`
                              : 'Enviar QR por E-mail'}
                          </button>
                        )}
                      </div>
                    </td>

                    {/* Status / Baixa */}
                    <td className="py-3.5 px-4 align-top">
                      {item.status === 'delivered' ? (
                        <div className="space-y-1">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                            <CheckCircle2 size={13} />
                            Entregue
                          </span>
                          <div className="text-[11px] text-slate-500">
                            {item.delivered_at
                              ? new Date(item.delivered_at).toLocaleDateString('pt-BR')
                              : ''}
                            {item.delivered_by ? ` • ${item.delivered_by}` : ''}
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                          <Clock size={13} />
                          Pendente
                        </span>
                      )}
                    </td>

                    {/* Ações */}
                    <td className="py-3.5 px-4 align-top text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => handleToggleDelivery(item)}
                          title={item.status === 'delivered' ? 'Reverter para Pendente' : 'Dar Baixa (Marcar como Entregue)'}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
                            item.status === 'delivered'
                              ? 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          }`}
                        >
                          {item.status === 'delivered' ? (
                            <>
                              <RotateCcw size={13} />
                              Reverter
                            </>
                          ) : (
                            <>
                              <CheckCircle2 size={13} />
                              Dar Baixa
                            </>
                          )}
                        </button>

                        <button
                          onClick={() => openEditPersonModal(item)}
                          title="Editar dados"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <Edit2 size={15} />
                        </button>

                        <button
                          onClick={() => handleDeletePerson(item)}
                          title="Remover da lista"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Leitor de QR Code */}
      <QrScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        currentUserName={user?.name || 'Administrador'}
        currentUserId={user?.id}
        onDelivered={(updated) => {
          setDistributions((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
          showToast(`Baixa registrada para ${updated.full_name}!`);
        }}
      />

      {/* Modal: Visualizar QR Code */}
      {qrPreviewItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-6 text-center space-y-4 border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">QR Code do Kit</h3>
              <button
                onClick={() => setQrPreviewItem(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <p className="font-bold text-slate-900">{qrPreviewItem.full_name}</p>
              <p className="text-xs text-slate-500">
                {qrPreviewItem.kit?.name || 'Kit não atribuído'}
              </p>
            </div>

            <div className="flex justify-center">
              <QrCodeDisplay
                value={qrPreviewItem.qr_code_token}
                size={210}
                showDownload
                downloadFileName={`qrcode-${qrPreviewItem.qr_code_token}.png`}
              />
            </div>

            <div className="font-mono text-xs bg-slate-100 text-slate-800 py-2 px-3 rounded-xl font-bold">
              {qrPreviewItem.qr_code_token}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Registrar / Gerenciar Kits */}
      {isKitsModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2">
                <Package size={18} className="text-teal-600" />
                <h3 className="font-bold text-slate-900">Registrar e Configurar Kits</h3>
              </div>
              <button
                onClick={() => setIsKitsModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              <form onSubmit={handleSaveKit} className="space-y-4 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <h4 className="text-sm font-bold text-slate-800">
                  {editingKit ? `Editando: ${editingKit.name}` : 'Novo Kit'}
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Nome do Kit *</label>
                    <input
                      type="text"
                      required
                      value={kitName}
                      onChange={(e) => setKitName(e.target.value)}
                      placeholder="Ex: Kit Mantenedor 2026"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Público-Alvo *</label>
                    <select
                      value={kitAudience}
                      onChange={(e) => setKitAudience(e.target.value as KitTargetAudience)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                    >
                      <option value="mantenedor">Mantenedores Mensais / Padrinhos</option>
                      <option value="esporadico">Doações Esporádicas</option>
                      <option value="ambos">Todos os Perfis</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Descrição / Itens</label>
                    <input
                      type="text"
                      value={kitDesc}
                      onChange={(e) => setKitDesc(e.target.value)}
                      placeholder="Ex: Camiseta, ecobag e carta de agradecimento"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Estoque (opcional)</label>
                    <input
                      type="number"
                      min={0}
                      value={kitStock}
                      onChange={(e) => setKitStock(e.target.value)}
                      placeholder="Ex: 100"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingKit}
                    className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Plus size={15} />
                    {savingKit ? 'Salvando...' : editingKit ? 'Salvar Alterações' : 'Registrar Kit'}
                  </button>
                  {editingKit && (
                    <button
                      type="button"
                      onClick={openCreateKit}
                      className="px-3 py-2 rounded-xl bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      Cancelar Edição
                    </button>
                  )}
                </div>
              </form>

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Kits Cadastrados
                </h4>
                {kits.length === 0 ? (
                  <p className="text-xs text-slate-400">Nenhum kit cadastrado ainda.</p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                    {kits.map((k) => (
                      <div key={k.id} className="p-3.5 flex items-center justify-between gap-3 bg-white">
                        <div>
                          <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                            <span>{k.name}</span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 text-teal-700 border border-teal-200">
                              {AUDIENCE_LABELS[k.target_audience]}
                            </span>
                          </div>
                          {k.description && <p className="text-xs text-slate-500 mt-0.5">{k.description}</p>}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => openEditKit(k)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            <Edit2 size={15} />
                          </button>
                          <button
                            onClick={() => handleDeleteKit(k)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Adicionar / Editar Pessoa */}
      {isPersonModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2">
                <UserPlus size={18} className="text-teal-600" />
                <h3 className="font-bold text-slate-900">
                  {editingPerson ? 'Editar Dados do Apoiador' : 'Adicionar Pessoa (Fora da Stripe)'}
                </h3>
              </div>
              <button
                onClick={() => setIsPersonModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSavePerson} className="p-6 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nome Completo *</label>
                <input
                  type="text"
                  required
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">E-mail</label>
                  <input
                    type="email"
                    value={personEmail}
                    onChange={(e) => setPersonEmail(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Celular</label>
                  <input
                    type="text"
                    value={personPhone}
                    onChange={(e) => setPersonPhone(e.target.value)}
                    placeholder="(11) 99999-9999"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Endereço Completo</label>
                <input
                  type="text"
                  value={personAddress}
                  onChange={(e) => setPersonAddress(e.target.value)}
                  placeholder="Rua, número, bairro, cidade - UF"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-2">Classificação na YAH Hope</label>
                <div className="flex flex-wrap gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={personMantenedor}
                      onChange={(e) => setPersonMantenedor(e.target.checked)}
                      className="rounded border-slate-300 text-teal-600"
                    />
                    Mantenedora
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={personPadrinho}
                      onChange={(e) => setPersonPadrinho(e.target.checked)}
                      className="rounded border-slate-300 text-teal-600"
                    />
                    Padrinha
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={personEsporadico}
                      onChange={(e) => setPersonEsporadico(e.target.checked)}
                      className="rounded border-slate-300 text-teal-600"
                    />
                    Doação Esporádica
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Parceira desde</label>
                  <input
                    type="date"
                    value={personPartnerSince}
                    onChange={(e) => setPersonPartnerSince(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Kit Atribuído</label>
                  <select
                    value={personKitId}
                    onChange={(e) => setPersonKitId(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="">Selecionar Kit...</option>
                    {kits.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Observações</label>
                <textarea
                  rows={2}
                  value={personNotes}
                  onChange={(e) => setPersonNotes(e.target.value)}
                  placeholder="Ex: Doação feita via PIX direto em 10/2026"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsPersonModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingPerson}
                  className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingPerson ? 'Salvando...' : editingPerson ? 'Salvar' : 'Adicionar e Gerar QR Code'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
