import React, { useState, useEffect, useMemo } from 'react';
import { X, Send, DollarSign, Calendar, Wallet, Layers, FileText, CheckCircle2, Building2, RefreshCw, ArrowRightLeft, Sparkles, TrendingUp, History } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { Transaction, TransactionCategory } from '../../../pages/admin/Finance';
import { Project } from '../../../lib/mockData';
import { getMznToBrlRate, ExchangeRateResult } from '../../../services/currencyService';
import {
  INTERNAL_REPASSE_TAG,
  isInternalRepasseTransaction,
  isProjectOwnIncomeTransaction,
  calculateMonthlyFixedTotal,
  getLocalMonthKey,
  buildSafeMonthDate
} from '../../../services/financeTransactionService';
import { getLocalPaymentAccounts } from '../../../services/paymentAccountService';

const MONTH_NAMES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const SHORT_MONTH_NAMES_PT = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
];

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${MONTH_NAMES_PT[m - 1]} de ${y}`;
}

function formatShortMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${SHORT_MONTH_NAMES_PT[m - 1]}/${y}`;
}

function getTodayLocalDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export interface RepassePayload {
  projectName: string;
  module: string;
  amount: number;
  date: string;
  account: string;
  description: string;
  notes?: string;
  category_id?: string;
  currency?: 'BRL' | 'MZN';
  original_amount?: number;
  exchange_rate?: number;
}

interface ProjectRepasseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (repasse: RepassePayload) => Promise<void> | void;
  defaultModule?: 'nutrition' | 'communication' | 'global' | string;
  defaultAmount?: number;
  defaultMonth?: string;
  categories?: TransactionCategory[];
  projects?: Project[];
  transactions?: Transaction[];
  availableCentralCash?: number;
  lockModule?: boolean;
  selectedMonth?: string;
}

export function ProjectRepasseModal({
  isOpen,
  onClose,
  onSave,
  defaultModule = 'nutrition',
  defaultAmount,
  defaultMonth,
  categories = [],
  projects = [],
  transactions = [],
  availableCentralCash,
  lockModule = false,
  selectedMonth
}: ProjectRepasseModalProps) {
  const [selectedModule, setSelectedModule] = useState<string>(defaultModule);
  const [currency, setCurrency] = useState<'BRL' | 'MZN'>('BRL');
  const [amount, setAmount] = useState(''); // Valor em BRL quando BRL, ou MT quando MZN
  const [amountSecondary, setAmountSecondary] = useState(''); // Valor convertido na outra moeda (editável)
  const [isCustomConversion, setIsCustomConversion] = useState(false);
  const [exchangeRate, setExchangeRate] = useState<number>(0.08103);
  const [officialRate, setOfficialRate] = useState<number>(0.08103);
  const [rateInfo, setRateInfo] = useState<ExchangeRateResult | null>(null);
  const [isLoadingRate, setIsLoadingRate] = useState(false);

  const [date, setDate] = useState(getTodayLocalDate());
  const [competenceMonth, setCompetenceMonth] = useState<string>(getLocalMonthKey());
  const [account, setAccount] = useState('Conta Principal');
  const [description, setDescription] = useState('');
  const [isDescriptionEdited, setIsDescriptionEdited] = useState(false);
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const currentMonthKey = getLocalMonthKey();
  const activeMonthKey = competenceMonth || currentMonthKey;

  const isRetroactive = activeMonthKey < currentMonthKey;

  const getModuleDisplayName = (mod: string) => {
    if (mod === 'nutrition') return 'Casa Nutri';
    if (mod === 'communication') return 'Comunicação';
    const matchedProj = projects.find(p => p.id === mod || p.name.toLowerCase() === mod.toLowerCase());
    if (matchedProj) return matchedProj.name;
    return mod;
  };

  const buildDefaultDescription = (mod: string, monthKey: string) => {
    const name = getModuleDisplayName(mod);
    if (monthKey < currentMonthKey) {
      return `Repasse Retroativo (${formatShortMonthLabel(monthKey)}) - ${name}`;
    }
    return `Repasse Orçamentário - ${name}`;
  };

  const computeSummaryForMonth = (mod: string, monthKey: string) => {
    const modNameLower = getModuleDisplayName(mod).toLowerCase();
    const modLower = mod.toLowerCase();

    const repassedMonth = transactions
      .filter(t => {
        if (!isInternalRepasseTransaction(t)) return false;
        const tMod = (t.module || '').toLowerCase();
        const tDesc = (t.description || '').toLowerCase();
        const matchesMod = tMod === modLower || tDesc.includes(modNameLower);
        return matchesMod && (t.date || '').startsWith(monthKey);
      })
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

    const ownIncomeMonth = transactions
      .filter(t => isProjectOwnIncomeTransaction(t) && t.status === 'completed' && (t.module || '').toLowerCase() === modLower && (t.date || '').startsWith(monthKey))
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

    const moduleExpenses = transactions.filter(t => {
      if (t.type !== 'expense') return false;
      const tMod = (t.module || '').toLowerCase();
      return tMod === modLower;
    });

    const fixedMonthlyCost = calculateMonthlyFixedTotal(moduleExpenses, monthKey);

    const variableMonthCost = moduleExpenses
      .filter(t => t.expense_type !== 'fixed' && (t.date || '').startsWith(monthKey))
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

    const matchedProj = projects.find(p => {
      const n = (p.name || '').toLowerCase();
      if (mod === 'nutrition') return n.includes('nutri');
      if (mod === 'communication') return n.includes('comunica') || p.module === 'communication';
      return p.id === mod || n === modNameLower;
    });

    const projectBudget = Number(matchedProj?.budget || 0);
    const calculatedMonthExpenses = fixedMonthlyCost + variableMonthCost;
    const targetMonthlyNeed = Math.max(calculatedMonthExpenses, projectBudget);
    const totalCovered = repassedMonth + ownIncomeMonth;
    const remainingToCover = Math.max(0, Number((targetMonthlyNeed - totalCovered).toFixed(2)));
    const uncoveredExpensesOnly = Math.max(0, Number((calculatedMonthExpenses - totalCovered).toFixed(2)));

    return {
      targetMonthlyNeed,
      calculatedMonthExpenses,
      projectBudget,
      repassedMonth,
      ownIncomeMonth,
      remainingToCover,
      uncoveredExpensesOnly
    };
  };

  // Cálculo automático de cobertura e sugestão inteligente para o projeto selecionado no mês ativo (atual ou retroativo)
  const moduleSummary = useMemo(
    () => computeSummaryForMonth(selectedModule, activeMonthKey),
    [selectedModule, transactions, projects, activeMonthKey]
  );

  // Opções de meses de competência (mês atual + últimos 12 meses + meses com lançamentos anteriores)
  const competenceMonthOptions = useMemo(() => {
    const keys = new Set<string>();
    keys.add(currentMonthKey);
    const [curY, curM] = currentMonthKey.split('-').map(Number);
    if (curY && curM) {
      for (let i = 1; i <= 12; i++) {
        const d = new Date(curY, curM - 1 - i, 1);
        keys.add(getLocalMonthKey(d));
      }
    }
    transactions.forEach(t => {
      if (t.date && /^\d{4}-\d{2}/.test(t.date)) {
        keys.add(t.date.slice(0, 7));
      }
    });
    if (activeMonthKey) {
      keys.add(activeMonthKey);
    }

    return Array.from(keys)
      .filter(k => k <= currentMonthKey)
      .sort((a, b) => b.localeCompare(a))
      .map(key => {
        const sum = computeSummaryForMonth(selectedModule, key);
        return {
          key,
          label: formatMonthLabel(key),
          isCurrent: key === currentMonthKey,
          remainingToCover: sum.remainingToCover,
          uncoveredExpensesOnly: sum.uncoveredExpensesOnly,
          repassedMonth: sum.repassedMonth
        };
      });
  }, [currentMonthKey, transactions, selectedModule, activeMonthKey, projects]);

  const applySuggestedBrlAmount = (brlVal: number) => {
    if (brlVal <= 0) return;
    if (currency === 'BRL') {
      setAmount(brlVal.toFixed(2));
      if (exchangeRate > 0) {
        setAmountSecondary((brlVal / exchangeRate).toFixed(2));
      }
    } else {
      // Se estiver em modo MZN, preenche o BRL secundário e converte o MT primário
      setAmountSecondary(brlVal.toFixed(2));
      if (exchangeRate > 0) {
        setAmount((brlVal / exchangeRate).toFixed(2));
      }
    }
  };

  useEffect(() => {
    if (isOpen) {
      const mod = defaultModule || 'nutrition';
      const initialMonth =
        defaultMonth && defaultMonth !== 'all'
          ? defaultMonth
          : selectedMonth && selectedMonth !== 'all'
          ? selectedMonth
          : currentMonthKey;
      const initialDate =
        initialMonth < currentMonthKey
          ? buildSafeMonthDate(initialMonth, 31)
          : initialMonth > currentMonthKey
          ? buildSafeMonthDate(initialMonth, 1)
          : getTodayLocalDate();

      setSelectedModule(mod);
      setCompetenceMonth(initialMonth);
      setDate(initialDate);
      setDescription(buildDefaultDescription(mod, initialMonth));
      setIsDescriptionEdited(false);
      setAmount(defaultAmount && defaultAmount > 0 ? defaultAmount.toFixed(2) : '');
      setAmountSecondary('');
      setIsCustomConversion(false);
      setCurrency('BRL');
      setNotes('');

      setIsLoadingRate(true);
      getMznToBrlRate()
        .then(info => {
          setRateInfo(info);
          setOfficialRate(info.rate);
          setExchangeRate(info.rate);
        })
        .catch(() => {})
        .finally(() => setIsLoadingRate(false));
    }
  }, [isOpen, defaultModule, defaultAmount, defaultMonth, selectedMonth]);

  if (!isOpen) return null;

  const handleModuleChange = (newMod: string) => {
    setSelectedModule(newMod);
    if (!isDescriptionEdited) {
      setDescription(buildDefaultDescription(newMod, activeMonthKey));
    }
  };

  const handleCompetenceMonthChange = (newMonthKey: string) => {
    setCompetenceMonth(newMonthKey);
    const newDate =
      newMonthKey < currentMonthKey
        ? buildSafeMonthDate(newMonthKey, 31)
        : getTodayLocalDate();
    setDate(newDate);
    if (!isDescriptionEdited) {
      setDescription(buildDefaultDescription(selectedModule, newMonthKey));
    }
  };

  const handleDateChange = (newDate: string) => {
    if (isRetroactive && newDate && /^\d{4}-\d{2}/.test(newDate) && newDate.slice(0, 7) !== competenceMonth) {
      // Mantém a data dentro do mês de competência retroativo escolhido
      setDate(buildSafeMonthDate(competenceMonth, 31));
      return;
    }
    setDate(newDate);
    if (!isRetroactive && newDate && /^\d{4}-\d{2}/.test(newDate)) {
      const mKey = newDate.slice(0, 7);
      setCompetenceMonth(mKey);
      if (!isDescriptionEdited) {
        setDescription(buildDefaultDescription(selectedModule, mKey));
      }
    }
  };

  const handleRefreshRate = async () => {
    setIsLoadingRate(true);
    try {
      const info = await getMznToBrlRate(true);
      setRateInfo(info);
      setOfficialRate(info.rate);
      setExchangeRate(info.rate);
      setIsCustomConversion(false);
      const primary = parseFloat(amount);
      if (!isNaN(primary) && primary > 0) {
        if (currency === 'MZN') {
          setAmountSecondary((primary * info.rate).toFixed(2));
        } else if (amountSecondary) {
          setAmountSecondary((primary / info.rate).toFixed(2));
        }
      }
    } finally {
      setIsLoadingRate(false);
    }
  };

  const handlePrimaryAmountChange = (val: string) => {
    setAmount(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) {
      if (currency === 'MZN') {
        if (isCustomConversion && parseFloat(amountSecondary) > 0) {
          setExchangeRate(parseFloat(amountSecondary) / num);
        } else {
          setAmountSecondary((num * exchangeRate).toFixed(2));
        }
      } else {
        // BRL primary: se já tem MT informado, atualiza a taxa
        const secMzn = parseFloat(amountSecondary);
        if (!isNaN(secMzn) && secMzn > 0) {
          setExchangeRate(num / secMzn);
        }
      }
    } else if (!isCustomConversion) {
      setAmountSecondary('');
    }
  };

  const handleSecondaryAmountChange = (val: string) => {
    setAmountSecondary(val);
    setIsCustomConversion(true);
    const primary = parseFloat(amount);
    const secondary = parseFloat(val);
    if (!isNaN(primary) && primary > 0 && !isNaN(secondary) && secondary > 0) {
      if (currency === 'MZN') {
        // primary = MT, secondary = R$
        setExchangeRate(secondary / primary);
      } else {
        // primary = R$, secondary = MT
        setExchangeRate(primary / secondary);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrimary = parseFloat(amount.replace(',', '.'));
    const parsedSecondary = parseFloat(amountSecondary.replace(',', '.'));

    if (!parsedPrimary || parsedPrimary <= 0) {
      alert('Informe um valor válido para o repasse.');
      return;
    }

    let finalAmountBrl = parsedPrimary;
    let finalOriginalMzn: number | undefined = undefined;
    let finalRate = 1;
    const hasMzn = currency === 'MZN' || (!isNaN(parsedSecondary) && parsedSecondary > 0);

    if (currency === 'MZN') {
      finalOriginalMzn = parsedPrimary;
      finalAmountBrl = (!isNaN(parsedSecondary) && parsedSecondary > 0)
        ? Number(parsedSecondary.toFixed(2))
        : Number((parsedPrimary * exchangeRate).toFixed(2));
      finalRate = parsedPrimary > 0 ? (finalAmountBrl / parsedPrimary) : exchangeRate;
    } else if (!isNaN(parsedSecondary) && parsedSecondary > 0) {
      finalAmountBrl = Number(parsedPrimary.toFixed(2));
      finalOriginalMzn = parsedSecondary;
      finalRate = parsedSecondary > 0 ? (finalAmountBrl / parsedSecondary) : exchangeRate;
    }

    const incomeCat =
      categories.find(c => c.type === 'income' && c.id !== 'cat_sponsorship' && c.id !== 'cat_monthly_maintainer') ||
      categories.find(c => c.type === 'income');
    const projectName = getModuleDisplayName(selectedModule);
    const formattedMzn = finalOriginalMzn
      ? finalOriginalMzn.toLocaleString('pt-BR', { minimumFractionDigits: 2 })
      : '';
    const descBase = description.trim() || `Repasse para ${projectName}`;
    const descWithMzn = hasMzn && formattedMzn && !descBase.includes('MT')
      ? `${descBase} (${formattedMzn} MT)`
      : descBase;

    const mznNote = hasMzn && finalOriginalMzn
      ? `[Câmbio Repasse] Valor em Meticais: ${formattedMzn} MT | Valor em Reais: R$ ${finalAmountBrl.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} (Taxa: 1 BRL = ${(1 / finalRate).toFixed(2)} MT)`
      : '';

    setIsSubmitting(true);
    try {
      await onSave({
        projectName,
        module: selectedModule,
        amount: finalAmountBrl,
        date,
        account,
        description: descWithMzn,
        notes: [INTERNAL_REPASSE_TAG, notes.trim(), mznNote].filter(Boolean).join(' • ') || undefined,
        category_id: incomeCat?.id,
        currency: hasMzn ? 'MZN' : 'BRL',
        original_amount: hasMzn ? finalOriginalMzn : undefined,
        exchange_rate: hasMzn ? finalRate : 1
      });
      onClose();
    } catch (err) {
      console.error('Erro ao registrar repasse:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Projetos customizados que não são Casa Nutri nem Comunicação
  const extraProjects = projects.filter(p => {
    const n = p.name.toLowerCase();
    return !n.includes('nutri') && !n.includes('comunica');
  });

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
      <div className="bg-white rounded-[2.5rem] w-full max-w-lg shadow-2xl overflow-hidden border border-slate-100 flex flex-col max-h-[92vh]">
        
        {/* Header */}
        <div className="flex items-center justify-between p-6 sm:p-8 border-b border-slate-100 bg-gradient-to-r from-emerald-500/10 via-teal-500/5 to-transparent shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-emerald-600 text-white rounded-2xl shadow-lg shadow-emerald-600/30">
              <Send size={22} />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900">
                Repasse para Projeto
              </h2>
              <p className="text-slate-400 text-xs font-bold uppercase tracking-wider mt-0.5">
                Transferência do Caixa Central para o Projeto
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-2 hover:bg-slate-100 rounded-full transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-5 overflow-y-auto flex-1">
          
          {/* Seletor de Projeto Destino */}
          <div>
            <label className="block text-xs font-black uppercase tracking-wider text-slate-500 mb-2">
              Projeto / Setor de Destino
            </label>
            {lockModule ? (
              <div className="flex items-center gap-2 px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl font-bold text-slate-800 text-sm">
                <Building2 size={18} className="text-emerald-600" />
                {getModuleDisplayName(selectedModule)}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleModuleChange('nutrition')}
                    className={cn(
                      "flex items-center justify-center gap-2 p-3.5 rounded-2xl border-2 font-bold text-xs transition-all cursor-pointer",
                      selectedModule === 'nutrition' 
                        ? "border-emerald-600 bg-emerald-50 text-emerald-900 shadow-sm"
                        : "border-slate-200 text-slate-600 hover:border-slate-300"
                    )}
                  >
                    <Building2 size={16} className={selectedModule === 'nutrition' ? "text-emerald-600" : "text-slate-400"} />
                    Casa Nutri
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModuleChange('communication')}
                    className={cn(
                      "flex items-center justify-center gap-2 p-3.5 rounded-2xl border-2 font-bold text-xs transition-all cursor-pointer",
                      selectedModule === 'communication' 
                        ? "border-purple-600 bg-purple-50 text-purple-900 shadow-sm"
                        : "border-slate-200 text-slate-600 hover:border-slate-300"
                    )}
                  >
                    <Layers size={16} className={selectedModule === 'communication' ? "text-purple-600" : "text-slate-400"} />
                    Comunicação
                  </button>
                </div>

                {extraProjects.length > 0 && (
                  <select
                    value={selectedModule !== 'nutrition' && selectedModule !== 'communication' ? selectedModule : ''}
                    onChange={e => { if (e.target.value) handleModuleChange(e.target.value); }}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="">Ou selecione outro projeto cadastrado...</option>
                    {extraProjects.map(p => (
                      <option key={p.id} value={p.id}>
                        Projeto: {p.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>

          {/* Seletor de Competência (Mês Atual ou Retroativo) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-black uppercase tracking-wider text-slate-500">
                Mês de Competência (Atual ou Retroativo)
              </label>
              {isRetroactive && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black uppercase tracking-wider">
                  <History size={11} />
                  Repasse Retroativo
                </span>
              )}
            </div>
            <div className="relative">
              <History size={16} className={cn("absolute left-3.5 top-1/2 -translate-y-1/2", isRetroactive ? "text-amber-600" : "text-slate-400")} />
              <select
                value={activeMonthKey}
                onChange={e => handleCompetenceMonthChange(e.target.value)}
                className={cn(
                  "w-full pl-10 pr-3 py-2.5 rounded-xl text-xs font-bold border focus:outline-none transition-colors",
                  isRetroactive
                    ? "bg-amber-50/70 border-amber-300 text-amber-950 focus:border-amber-500"
                    : "bg-slate-50 border-slate-200 text-slate-800 focus:border-emerald-500"
                )}
              >
                {competenceMonthOptions.map(opt => (
                  <option key={opt.key} value={opt.key}>
                    {opt.isCurrent ? `📅 Mês Atual: ${opt.label}` : `⏪ ${opt.label}`}
                    {opt.uncoveredExpensesOnly > 0
                      ? ` — Falta R$ ${opt.uncoveredExpensesOnly.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                      : opt.remainingToCover > 0
                      ? ` — Orçamento aberto: R$ ${opt.remainingToCover.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                      : opt.repassedMonth > 0
                      ? ' — ✓ Coberto'
                      : ''}
                  </option>
                ))}
              </select>
            </div>
            {isRetroactive && (
              <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2">
                Registrando repasse retroativo para <strong>{formatMonthLabel(activeMonthKey)}</strong>. O valor será somado ao histórico desse mês e descontado do Caixa Central disponível.
              </p>
            )}
          </div>

          {/* Card de Diagnóstico Mensal & Sugestão Inteligente de Repasse */}
          <div className={cn(
            "p-4 rounded-2xl border space-y-3",
            isRetroactive
              ? "bg-amber-50/50 border-amber-200/80"
              : "bg-emerald-50/70 border-emerald-200/80"
          )}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className={cn(
                "text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5",
                isRetroactive ? "text-amber-900" : "text-emerald-900"
              )}>
                <Sparkles size={13} className={isRetroactive ? "text-amber-600" : "text-emerald-600"} />
                {formatShortMonthLabel(activeMonthKey)}: {getModuleDisplayName(selectedModule)}
              </span>
              {availableCentralCash !== undefined && (
                <span className="text-[10px] font-bold bg-white/90 text-slate-700 px-2.5 py-0.5 rounded-full border border-emerald-200">
                  Caixa Livre: <strong>R$ {availableCentralCash.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</strong>
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 text-center bg-white/90 p-2.5 rounded-xl border border-emerald-100">
              <div>
                <p className="text-[9px] font-black uppercase tracking-wider text-slate-400">Demanda Mês</p>
                <p className="text-xs font-black text-slate-900 mt-0.5">
                  R$ {moduleSummary.targetMonthlyNeed.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </p>
              </div>
              <div className="border-x border-slate-100">
                <p className="text-[9px] font-black uppercase tracking-wider text-slate-400">Já Repassado</p>
                <p className="text-xs font-black text-emerald-700 mt-0.5">
                  R$ {moduleSummary.repassedMonth.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </p>
              </div>
              <div>
                <p className="text-[9px] font-black uppercase tracking-wider text-slate-400">Falta Cobrir</p>
                <p className={cn(
                  "text-xs font-black mt-0.5",
                  moduleSummary.remainingToCover > 0 ? "text-amber-700" : "text-emerald-600"
                )}>
                  {moduleSummary.remainingToCover > 0
                    ? `R$ ${moduleSummary.remainingToCover.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                    : '100% Coberto ✓'}
                </p>
              </div>
            </div>

            {(moduleSummary.remainingToCover > 0 || moduleSummary.targetMonthlyNeed > 0) && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span className="text-[10px] font-bold text-emerald-800">Preencher rápido:</span>
                {moduleSummary.remainingToCover > 0 && (
                  <button
                    type="button"
                    onClick={() => applySuggestedBrlAmount(moduleSummary.remainingToCover)}
                    className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-black transition-all cursor-pointer shadow-2xs"
                  >
                    Sugerir Restante: R$ {moduleSummary.remainingToCover.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </button>
                )}
                {moduleSummary.targetMonthlyNeed > 0 && moduleSummary.targetMonthlyNeed !== moduleSummary.remainingToCover && (
                  <button
                    type="button"
                    onClick={() => applySuggestedBrlAmount(moduleSummary.targetMonthlyNeed)}
                    className="px-2.5 py-1 bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-lg text-[11px] font-bold transition-all cursor-pointer"
                  >
                    Custo Total Mês: R$ {moduleSummary.targetMonthlyNeed.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Moeda e Conversão BRL / MZN */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-black uppercase tracking-wider text-slate-500">
                Moeda do Repasse
              </label>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setCurrency('BRL')}
                  className={cn(
                    "px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                    currency === 'BRL' ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
                  )}
                >
                  🇧🇷 BRL (R$)
                </button>
                <button
                  type="button"
                  onClick={() => setCurrency('MZN')}
                  className={cn(
                    "px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                    currency === 'MZN' ? "bg-emerald-600 text-white shadow-2xs" : "text-slate-500"
                  )}
                >
                  🇲🇿 MZN + R$
                </button>
              </div>
            </div>

            {currency === 'MZN' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Valor em Meticais (MT) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-black text-slate-400 text-sm">
                      MT
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={amount}
                      onChange={e => handlePrimaryAmountChange(e.target.value)}
                      placeholder="Ex: 64000"
                      className="w-full pl-11 pr-3 py-3.5 bg-slate-50 border-2 border-slate-100 rounded-2xl font-black text-lg text-slate-900 focus:outline-none focus:border-emerald-500 focus:bg-white transition-all"
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-black uppercase tracking-wider text-emerald-700">
                      Valor em Reais (R$) *
                    </label>
                    <span className="text-[10px] font-bold text-emerald-600">
                      {isCustomConversion ? 'Cotação manual' : 'Editável'}
                    </span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-black text-emerald-600 text-sm">
                      R$
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={amountSecondary}
                      onChange={e => handleSecondaryAmountChange(e.target.value)}
                      placeholder="0,00"
                      className="w-full pl-11 pr-3 py-3.5 bg-emerald-50/50 border-2 border-emerald-200 rounded-2xl font-black text-lg text-emerald-950 focus:outline-none focus:border-emerald-600 focus:bg-white transition-all"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-500 mb-1.5">
                    Valor do Repasse (R$) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 font-black text-slate-400 text-lg">
                      R$
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={amount}
                      onChange={e => handlePrimaryAmountChange(e.target.value)}
                      placeholder="0,00"
                      className="w-full pl-12 pr-4 py-3.5 bg-slate-50 border-2 border-slate-100 rounded-2xl font-black text-xl text-slate-900 focus:outline-none focus:border-emerald-500 focus:bg-white transition-all shadow-inner"
                    />
                  </div>
                </div>

                {/* Opcional em Meticais */}
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                      <ArrowRightLeft size={12} className="text-emerald-600" />
                      Valor recebido em Meticais (MT) <span className="text-slate-400 font-normal">(Opcional)</span>
                    </span>
                    {amountSecondary && parseFloat(amountSecondary) > 0 && parseFloat(amount) > 0 && (
                      <span className="text-[10px] font-black text-emerald-700">
                        1 BRL = {(parseFloat(amountSecondary) / parseFloat(amount)).toFixed(2)} MT
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black text-slate-400">MT</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={amountSecondary}
                      onChange={e => handleSecondaryAmountChange(e.target.value)}
                      placeholder="Informe os Meticais se já foi convertido..."
                      className="w-full pl-10 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Data e Conta de Origem */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-black uppercase tracking-wider text-slate-500 mb-2">
                {isRetroactive ? 'Data Contábil no Mês' : 'Data da Transferência'}
              </label>
              <div className="relative">
                <Calendar size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="date"
                  required
                  value={date}
                  min={isRetroactive ? `${competenceMonth}-01` : undefined}
                  max={isRetroactive ? buildSafeMonthDate(competenceMonth, 31) : undefined}
                  onChange={e => handleDateChange(e.target.value)}
                  className="w-full pl-10 pr-3 py-3 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none focus:border-emerald-500"
                />
              </div>
              {isRetroactive && (
                <p className="text-[10px] text-amber-700 font-semibold mt-1">
                  Fixada em {formatMonthLabel(competenceMonth)} para entrar no mês correto.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-black uppercase tracking-wider text-slate-500 mb-2">
                Conta de Origem
              </label>
              <div className="relative">
                <Wallet size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <select
                  value={account}
                  onChange={e => setAccount(e.target.value)}
                  className="w-full pl-10 pr-3 py-3 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none focus:border-emerald-500"
                >
                  {Array.from(new Set([
                    'Conta Principal',
                    'Conta Doações & Padrinhos',
                    'Fundo de Reserva',
                    'Conta Projetos',
                    ...getLocalPaymentAccounts().map(a => a.name)
                  ])).map(accName => (
                    <option key={accName} value={accName}>{accName}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Descrição */}
          <div>
            <label className="block text-xs font-black uppercase tracking-wider text-slate-500 mb-2">
              Descrição / Finalidade
            </label>
            <input
              type="text"
              required
              value={description}
              onChange={e => {
                setDescription(e.target.value);
                setIsDescriptionEdited(true);
              }}
              placeholder="Ex: Repasse Orçamentário Mensal"
              className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Observações */}
          <div>
            <label className="block text-xs font-black uppercase tracking-wider text-slate-500 mb-2">
              Observações (Opcional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Informações adicionais sobre a destinação deste repasse..."
              className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:border-emerald-500 resize-none"
            />
          </div>

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 transition-all"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-emerald-600/30 transition-all active:scale-95 disabled:opacity-50"
            >
              <CheckCircle2 size={16} />
              {isSubmitting ? 'Salvando...' : 'Confirmar Repasse'}
            </button>
          </div>

        </form>

      </div>
    </div>
  );
}
