import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { 
  DollarSign, 
  Plus, 
  TrendingUp, 
  TrendingDown, 
  Wallet, 
  ArrowDownRight,
  Filter, 
  Download, 
  Calendar, 
  Layers, 
  CheckCircle2, 
  Clock, 
  Search, 
  Tag, 
  Repeat,
  ShieldCheck,
  Send,
  ShoppingCart,
  Trash2
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';
import { TransactionModal } from '../../components/admin/finance/TransactionModal';
import { MonthlyExpensesManager } from '../../components/admin/finance/MonthlyExpensesManager';
import { ExpenseModal, ExpensePayload } from '../../components/admin/finance/ExpenseModal';
import { ManageCostsAccessModal } from '../../components/admin/finance/ManageCostsAccessModal';
import { CostsAccessGuard } from '../../components/common/CostsAccessGuard';
import { NutritionPurchasingPlanner } from '../../components/nutrition/NutritionPurchasingPlanner';
import { 
  fetchModuleTransactions, 
  saveExpenseTransaction, 
  deleteModuleTransaction, 
  toggleModuleTransactionStatus, 
  updateModuleTransactionPayment,
  getLocalMonthKey,
  isInternalRepasseTransaction
} from '../../services/financeTransactionService';
import { useConfirm } from '../../contexts/ConfirmContext';
import { useAuth } from '../../contexts/AuthContext';
import { Transaction, TransactionCategory } from '../admin/Finance';
import { getLocalCategories, fetchAndSyncCategories } from '../../services/financeCategoryService';

export function NutritionFinance() {
  const { user } = useAuth();
  const { confirm } = useConfirm();
  const isMasterAdmin = user?.role === 'ADMIN' || user?.email?.toLowerCase() === 'contato@yahhope.com';

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as 'expenses' | 'transactions' | 'planning') || 'expenses';
  const [activeTab, setActiveTab] = useState<'expenses' | 'transactions' | 'planning'>(initialTab);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam && (tabParam === 'expenses' || tabParam === 'transactions' || tabParam === 'planning')) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  const handleTabChange = (tab: 'expenses' | 'transactions' | 'planning') => {
    setActiveTab(tab);
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      return next;
    }, { replace: true });
  };
  
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<TransactionCategory[]>(getLocalCategories());

  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [expenseModalType, setExpenseModalType] = useState<'fixed' | 'variable'>('fixed');
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense'>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'completed' | 'pending'>('all');

  const fetchData = async () => {
    try {
      const [txs, syncedCats] = await Promise.all([
        fetchModuleTransactions('nutrition'),
        fetchAndSyncCategories()
      ]);
      setTransactions(txs);
      if (syncedCats) setCategories(syncedCats);
    } catch (e) {
      console.error('Error fetching nutrition finance data:', e);
    }
  };

  useEffect(() => {
    fetchData();

    const channels = supabase.channel('nutrition-finance-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_transactions' }, () => fetchData())
      .subscribe();

    return () => {
      supabase.removeChannel(channels);
    };
  }, []);

  const currentMonthKey = useMemo(() => getLocalMonthKey(), []);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);

  const formatMonthLabel = React.useCallback((monthKey: string) => {
    const parts = monthKey.split('-');
    if (parts.length === 2) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const dateObj = new Date(year, month, 1);
      const raw = dateObj.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
      return raw.charAt(0).toUpperCase() + raw.slice(1);
    }
    return monthKey;
  }, []);

  const currentMonthLabel = useMemo(() => formatMonthLabel(currentMonthKey), [currentMonthKey, formatMonthLabel]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentMonthKey]);
    transactions.forEach(t => {
      if (t.date && t.date.length >= 7) {
        set.add(t.date.substring(0, 7));
      }
    });
    return Array.from(set)
      .sort((a, b) => b.localeCompare(a))
      .map(key => ({ key, label: formatMonthLabel(key) }));
  }, [transactions, currentMonthKey, formatMonthLabel]);

  const selectedMonthLabel = useMemo(
    () => (selectedMonth === 'all' ? 'Todos os Meses' : formatMonthLabel(selectedMonth)),
    [selectedMonth, formatMonthLabel]
  );

  const stats = useMemo(() => {
    const getMznVal = (t: Transaction) =>
      Number(t.original_amount ?? (t.exchange_rate ? t.amount / t.exchange_rate : 0)) || 0;

    // 1. Métricas de Todos os Meses (Geral / Acumulado Histórico Realizado)
    // Repasses internos (isInternalRepasseTransaction) são contabilizados assim como na Central Financeira ADM e no Modal de Repasse
    const allIncomes = transactions.filter(
      t => t.type === 'income' && (t.status === 'completed' || isInternalRepasseTransaction(t))
    );
    const allExpenses = transactions.filter(t => t.type === 'expense');
    const allCompletedExpenses = allExpenses.filter(t => t.status === 'completed');

    const totalIncome = allIncomes.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
    const totalIncomeMzn = allIncomes
      .filter(t => t.currency === 'MZN')
      .reduce((acc, t) => acc + getMznVal(t), 0);
    const totalExpense = allCompletedExpenses.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
    const totalExpenseMzn = allCompletedExpenses
      .filter(t => t.currency === 'MZN')
      .reduce((acc, t) => acc + getMznVal(t), 0);
    const totalBalance = totalIncome - totalExpense;

    // 2. Métricas do Período Selecionado (mês específico ou 'all')
    const matchesSelected = (dateStr?: string) =>
      selectedMonth === 'all' || (dateStr ? dateStr.startsWith(selectedMonth) : false);

    const periodIncomes = allIncomes.filter(t => matchesSelected(t.date));
    const periodIncome = periodIncomes.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
    const periodIncomeMzn = periodIncomes
      .filter(t => t.currency === 'MZN')
      .reduce((acc, t) => acc + getMznVal(t), 0);

    const periodPendingIncomes = transactions.filter(
      t => t.type === 'income' && t.status === 'pending' && !isInternalRepasseTransaction(t) && matchesSelected(t.date)
    );
    const periodPendingIncome = periodPendingIncomes.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

    const periodExpenses = allExpenses.filter(t => matchesSelected(t.date));
    const periodPaidExpensesList = periodExpenses.filter(t => t.status === 'completed');
    const periodPendingExpensesList = periodExpenses.filter(t => t.status === 'pending');

    const periodPaidExpense = periodPaidExpensesList.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
    const periodPaidExpenseMzn = periodPaidExpensesList
      .filter(t => t.currency === 'MZN')
      .reduce((acc, t) => acc + getMznVal(t), 0);
    const periodPendingExpense = periodPendingExpensesList.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

    const periodTotalExpense = periodExpenses.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
    const periodTotalExpenseMzn = periodExpenses
      .filter(t => t.currency === 'MZN')
      .reduce((acc, t) => acc + getMznVal(t), 0);

    const periodBalance = periodIncome - periodPaidExpense;

    // 3. Resumo Mês a Mês (Entradas, Saídas e Saldo de cada mês)
    const monthlyBreakdown = availableMonths.map(m => {
      const mIncomes = allIncomes.filter(t => t.date && t.date.startsWith(m.key));
      const mExpenses = allExpenses.filter(t => t.date && t.date.startsWith(m.key));
      const mPaid = mExpenses.filter(t => t.status === 'completed');
      const mPending = mExpenses.filter(t => t.status === 'pending');

      const income = mIncomes.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
      const incomeMzn = mIncomes.filter(t => t.currency === 'MZN').reduce((acc, t) => acc + getMznVal(t), 0);
      const paidExpense = mPaid.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
      const paidExpenseMzn = mPaid.filter(t => t.currency === 'MZN').reduce((acc, t) => acc + getMznVal(t), 0);
      const pendingExpense = mPending.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
      const totalMonthExpense = mExpenses.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

      return {
        monthKey: m.key,
        monthLabel: m.label,
        income,
        incomeMzn,
        paidExpense,
        paidExpenseMzn,
        pendingExpense,
        totalExpense: totalMonthExpense,
        balance: income - paidExpense,
        count: mIncomes.length + mExpenses.length
      };
    });

    return {
      totalIncome,
      totalIncomeMzn,
      totalExpense,
      totalExpenseMzn,
      totalBalance,
      totalExpenseCount: allExpenses.length,
      periodIncome,
      periodIncomeMzn,
      periodPendingIncome,
      periodPaidExpense,
      periodPaidExpenseMzn,
      periodPendingExpense,
      periodTotalExpense,
      periodTotalExpenseMzn,
      periodBalance,
      periodExpenseCount: periodExpenses.length,
      monthlyBreakdown
    };
  }, [transactions, selectedMonth, availableMonths]);

  const filteredTransactions = useMemo(() => {
    return transactions
      .filter(t => {
        const matchesMonth = selectedMonth === 'all' || (t.date ? t.date.startsWith(selectedMonth) : false);
        const matchesType = filterType === 'all' || t.type === filterType;
        const matchesStatus = filterStatus === 'all' || t.status === filterStatus;
        const desc = t.description || '';
        const matchesSearch = desc.toLowerCase().includes((searchTerm || '').toLowerCase());
        return matchesMonth && matchesType && matchesStatus && matchesSearch;
      })
      .sort((a, b) => {
        const timeA = new Date(a.date || '').getTime() || 0;
        const timeB = new Date(b.date || '').getTime() || 0;
        return timeB - timeA;
      });
  }, [transactions, selectedMonth, filterType, filterStatus, searchTerm]);

  const handleSaveTransaction = async (
    newTx: Omit<Transaction, 'id'> & { rulerTarget?: string; id?: string }
  ) => {
    const basePayload: any = {
      description: newTx.description,
      amount: Number(newTx.amount),
      type: newTx.type,
      category_id: newTx.category_id || null,
      date: newTx.date,
      status: newTx.status || 'completed',
      account: newTx.account || 'Conta Projetos',
      module: 'nutrition',
      ...(newTx.expense_type ? { expense_type: newTx.expense_type } : {}),
      ...(newTx.recurrence ? { recurrence: newTx.recurrence } : {})
    };
    const fullPayload: any = {
      ...basePayload,
      currency: newTx.currency || 'BRL',
      ...(newTx.original_amount !== undefined ? { original_amount: newTx.original_amount } : {}),
      ...(newTx.exchange_rate !== undefined ? { exchange_rate: newTx.exchange_rate } : {}),
      ...(newTx.notes ? { notes: newTx.notes } : {})
    };

    let { data, error } = await supabase.from('finance_transactions').insert([fullPayload]).select();
    if (error && error.message?.includes('column')) {
      const retry = await supabase.from('finance_transactions').insert([basePayload]).select();
      data = retry.data;
      error = retry.error;
    }
    if (error) {
      console.error('Error saving transaction:', error);
      alert('Erro ao salvar transação: ' + error.message);
      return;
    }
    if (data && data[0]) {
      setTransactions(prev => [data[0] as Transaction, ...prev]);
    }
  };

  const handleSaveExpense = async (newExpense: ExpensePayload) => {
    try {
      const savedTx = await saveExpenseTransaction(newExpense, 'nutrition');
      setTransactions(prev => [savedTx, ...prev.filter(t => t.id !== savedTx.id)]);
      setIsExpenseModalOpen(false);
    } catch (e) {
      console.error('Erro ao salvar despesa na Nutrição:', e);
      alert('Erro inesperado ao salvar despesa.');
    }
  };

  const handleDeleteTransaction = async (id: string) => {
    try {
      await deleteModuleTransaction(id, 'nutrition');
      setTransactions(prev => prev.filter(t => t.id !== id));
    } catch (e) {
      setTransactions(prev => prev.filter(t => t.id !== id));
    }
  };

  const handleToggleStatus = async (id: string, currentStatus: 'completed' | 'pending') => {
    const nextStatus = currentStatus === 'completed' ? 'pending' : 'completed';
    try {
      await toggleModuleTransactionStatus(id, nextStatus, 'nutrition');
      setTransactions(prev => prev.map(t => t.id === id ? { ...t, status: nextStatus } : t));
    } catch (e) {
      setTransactions(prev => prev.map(t => t.id === id ? { ...t, status: nextStatus } : t));
    }
  };

  const handleUpdatePayment = async (
    id: string, 
    updates: { 
      status?: 'completed' | 'pending'; 
      amount?: number; 
      original_amount?: number; 
      exchange_rate?: number; 
      currency?: 'BRL' | 'MZN';
      date?: string; 
      notes?: string; 
      category_id?: string;
      description?: string;
    }
  ) => {
    try {
      await updateModuleTransactionPayment(id, updates, 'nutrition');
      setTransactions(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));
    } catch (e) {
      console.error('Error updating payment in NutritionFinance:', e);
      setTransactions(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));
    }
  };

  return (
    <CostsAccessGuard module="nutrition">
      <div className="space-y-8 animate-in fade-in duration-700">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-200">
                Casa Nutri
              </span>
              <span className="text-xs text-slate-400 font-bold">• Conectado ao Financeiro Global</span>
            </div>
            <h1 className="text-3xl font-extrabold text-emerald-950 tracking-tight flex items-center gap-3">
              <div className="p-2 bg-emerald-600 text-white rounded-xl shadow-md shadow-emerald-600/20">
                <DollarSign size={24} />
              </div>
              Custos & Finanças da Nutrição
            </h1>
            <p className="text-slate-500 mt-1 font-medium text-sm">
              Gestão de despesas fixas recorrentes, compras de insumos e controle de custos operacionais.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            {/* Botão de Controle de Acesso para Super Admin */}
            {isMasterAdmin && (
              <button
                onClick={() => setIsAccessModalOpen(true)}
                className="flex items-center gap-1.5 px-4 py-3 bg-white border-2 border-emerald-100 hover:border-emerald-300 text-emerald-800 rounded-2xl font-bold text-xs shadow-sm hover:bg-emerald-50/50 transition-all active:scale-95"
                title="Configurar colaboradores que podem ver os custos"
              >
                <ShieldCheck size={16} className="text-emerald-600" />
                Quem Tem Acesso
              </button>
            )}

            {/* Nova Entrada Própria */}
            <button
              onClick={() => setIsTxModalOpen(true)}
              className="flex-1 md:flex-none flex items-center justify-center gap-2 px-5 py-3 bg-white border-2 border-emerald-200 hover:border-emerald-400 text-emerald-800 rounded-2xl font-bold text-sm shadow-sm hover:bg-emerald-50 transition-all active:scale-95 cursor-pointer"
            >
              <Plus size={18} />
              Entrada Própria
            </button>

            {/* Novo Gasto */}
            <button 
              onClick={() => { setExpenseModalType('fixed'); setIsExpenseModalOpen(true); }}
              className="flex-1 md:flex-none flex items-center justify-center gap-2 px-6 py-3 bg-emerald-600 text-white rounded-2xl font-bold text-sm shadow-xl shadow-emerald-600/20 hover:bg-emerald-700 transition-all active:scale-95 cursor-pointer"
            >
              <Plus size={20} />
              Novo Gasto Nutrição
            </button>
          </div>
        </div>

        {/* Filtro de Período e Indicadores (Igual ao Financeiro ADM) */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white/80 backdrop-blur-sm p-3 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-black text-slate-500 uppercase tracking-wider pl-1">Visualização:</span>
            <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200/60 shadow-inner">
              <button
                type="button"
                onClick={() => setSelectedMonth(currentMonthKey)}
                className={cn(
                  "px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5",
                  selectedMonth === currentMonthKey
                    ? "bg-white text-emerald-900 shadow-sm border border-emerald-100" 
                    : "text-slate-500 hover:text-slate-800"
                )}
              >
                <Calendar size={13} className={selectedMonth === currentMonthKey ? "text-emerald-600" : "text-slate-400"} />
                Mês Atual ({currentMonthLabel})
              </button>
              <button
                type="button"
                onClick={() => setSelectedMonth('all')}
                className={cn(
                  "px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5",
                  selectedMonth === 'all'
                    ? "bg-white text-emerald-900 shadow-sm border border-emerald-100" 
                    : "text-slate-500 hover:text-slate-800"
                )}
              >
                <Layers size={13} className={selectedMonth === 'all' ? "text-emerald-600" : "text-slate-400"} />
                Todos os Meses (Acumulado)
              </button>
            </div>

            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-black text-slate-700 focus:ring-2 focus:ring-emerald-200 focus:border-emerald-300 cursor-pointer"
              title="Selecionar mês específico para visualizar entradas e saídas"
            >
              <option value="all">📅 Todos os Meses</option>
              {availableMonths.map(m => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div className="text-xs font-bold text-slate-400 pr-1">
            {selectedMonth === 'all'
              ? 'Exibindo histórico acumulado de todos os meses'
              : `Exibindo entradas e saídas de ${selectedMonthLabel}`
            }
          </div>
        </div>

        {/* Stats Cards (3 Colunas) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          
          {/* Valor Repassado / Entradas do Projeto */}
          <div className="bg-white p-6 rounded-3xl border border-emerald-100 shadow-xl shadow-emerald-50/60 hover:border-emerald-200 transition-all flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-start mb-4">
                <div className="p-3 bg-emerald-50 rounded-2xl text-emerald-600"><TrendingUp size={24} /></div>
                <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 font-black text-[10px] rounded-lg uppercase tracking-wider">
                  {selectedMonth === 'all' ? 'Entradas Acumuladas' : 'Entradas do Mês'}
                </span>
              </div>
              <p className="text-slate-400 text-xs font-bold uppercase tracking-widest">
                {selectedMonth === 'all' ? 'Valor Repassado / Entradas (Geral)' : `Valor Repassado / Entradas (${selectedMonthLabel})`}
              </p>
              <p className="text-3xl font-black text-slate-900 mt-1">
                R$ {stats.periodIncome.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </p>
              {stats.periodIncomeMzn > 0 && (
                <p className="text-xs font-bold text-emerald-600 mt-1">
                  🇲🇿 {stats.periodIncomeMzn.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} MT em Meticais
                </p>
              )}
              {stats.periodPendingIncome > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterType('income');
                    setFilterStatus('pending');
                    handleTabChange('transactions');
                  }}
                  className="text-[11px] font-bold text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-lg mt-1.5 inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  + R$ {stats.periodPendingIncome.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} pendente de confirmação • Confirmar no Extrato →
                </button>
              )}
              <p className="text-[11px] text-slate-400 font-bold mt-2">
                Repasses financeiros e entradas próprias do setor
              </p>
            </div>

            <div className="mt-4 pt-3 border-t border-emerald-50 flex items-center justify-between text-[11px]">
              <span className="text-slate-500 font-bold">
                Todos os Meses (Acumulado):
              </span>
              <span className="font-extrabold text-slate-800 bg-slate-50 px-2 py-0.5 rounded-lg border border-slate-200/60">
                R$ {stats.totalIncome.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
          
          {/* Despesas da Nutrição */}
          <div className="bg-white p-6 rounded-3xl border border-rose-100 shadow-xl shadow-rose-50/60 hover:border-rose-200 transition-all flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-start mb-4">
                <div className="p-3 bg-rose-50 rounded-2xl text-rose-600"><TrendingDown size={24} /></div>
                <span className="px-2.5 py-1 bg-rose-50 text-rose-700 font-black text-[10px] rounded-lg uppercase tracking-wider">
                  {stats.periodExpenseCount} itens no período
                </span>
              </div>
              <p className="text-slate-400 text-xs font-bold uppercase tracking-widest">
                {selectedMonth === 'all' ? 'Despesas Nutrição (Todos os Meses)' : `Despesas Nutrição (${selectedMonthLabel})`}
              </p>
              <p className="text-3xl font-black text-slate-900 mt-1">
                R$ {stats.periodTotalExpense.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </p>
              {stats.periodTotalExpenseMzn > 0 && (
                <p className="text-xs font-bold text-emerald-600 mt-1">
                  🇲🇿 ~ {stats.periodTotalExpenseMzn.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} MT em Meticais
                </p>
              )}
              <p className="text-[11px] text-slate-400 font-bold mt-2">
                Pagas: <strong className="text-rose-600">R$ {stats.periodPaidExpense.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</strong>
                {stats.periodPendingExpense > 0 && (
                  <> • Pendentes: <strong className="text-amber-600">R$ {stats.periodPendingExpense.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</strong></>
                )}
              </p>
            </div>

            <div className="mt-4 pt-3 border-t border-rose-50 flex items-center justify-between text-[11px]">
              <span className="text-slate-500 font-bold">
                Todos os Meses (Pagas):
              </span>
              <span className="font-extrabold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-lg border border-rose-100">
                R$ {stats.totalExpense.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} ({stats.totalExpenseCount} itens)
              </span>
            </div>
          </div>

          {/* Saldo Disponível no Setor */}
          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-xl shadow-slate-50/60 hover:border-slate-200 transition-all flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-start mb-4">
                <div className="p-3 bg-indigo-50 rounded-2xl text-indigo-600"><Wallet size={24} /></div>
                <span className={cn(
                  "px-2.5 py-1 font-black text-[10px] rounded-lg uppercase tracking-wider",
                  stats.periodBalance >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                )}>
                  {stats.periodBalance >= 0 ? 'Superávit' : 'Déficit'}
                </span>
              </div>
              <p className="text-slate-400 text-xs font-bold uppercase tracking-widest">
                {selectedMonth === 'all' ? 'Saldo no Setor (Acumulado)' : `Em Caixa (${selectedMonthLabel})`}
              </p>
              <p className={cn("text-3xl font-black mt-1", stats.periodBalance >= 0 ? "text-slate-900" : "text-rose-600")}>
                R$ {stats.periodBalance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-slate-400 font-bold mt-2">
                Entradas do período menos saídas pagas
              </p>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-50 flex items-center justify-between text-[11px]">
              <span className="text-slate-500 font-bold">
                Saldo Geral (Todos os Meses):
              </span>
              <span className={cn(
                "font-extrabold px-2 py-0.5 rounded-lg border",
                stats.totalBalance >= 0 
                  ? "text-emerald-700 bg-emerald-50 border-emerald-100" 
                  : "text-rose-700 bg-rose-50 border-rose-100"
              )}>
                R$ {stats.totalBalance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

        </div>

        {/* Content Box */}
        <div className="bg-white rounded-[2.5rem] border border-slate-100 shadow-2xl shadow-slate-200/50 overflow-hidden">
          
          {/* Tabs (Sem RH e Voluntários) */}
          <div className="px-8 pt-6 flex flex-wrap border-b border-slate-100 gap-1">
            <button 
              onClick={() => handleTabChange('expenses')}
              className={cn(
                "px-5 py-4 font-bold text-sm transition-all relative flex items-center gap-2",
                activeTab === 'expenses' ? "text-emerald-800" : "text-slate-400 hover:text-slate-600"
              )}
            >
              <Repeat size={15} className={activeTab === 'expenses' ? "text-emerald-600" : "text-slate-400"} />
              Custos Fixos & Variáveis
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                Gestão
              </span>
              {activeTab === 'expenses' && <div className="absolute bottom-0 left-5 right-5 h-1 bg-emerald-600 rounded-t-full"></div>}
            </button>

            <button 
              onClick={() => handleTabChange('transactions')}
              className={cn(
                "px-5 py-4 font-bold text-sm transition-all relative",
                activeTab === 'transactions' ? "text-slate-900" : "text-slate-400 hover:text-slate-600"
              )}
            >
              Extrato Geral
              {activeTab === 'transactions' && <div className="absolute bottom-0 left-5 right-5 h-1 bg-slate-900 rounded-t-full"></div>}
            </button>

            <button 
              onClick={() => handleTabChange('planning')}
              className={cn(
                "px-5 py-4 font-bold text-sm transition-all relative flex items-center gap-2",
                activeTab === 'planning' ? "text-emerald-800" : "text-slate-400 hover:text-slate-600"
              )}
            >
              <ShoppingCart size={15} className={activeTab === 'planning' ? "text-emerald-600" : "text-slate-400"} />
              Setor de Compras & Previsão
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200">
                Insumos
              </span>
              {activeTab === 'planning' && <div className="absolute bottom-0 left-5 right-5 h-1 bg-emerald-600 rounded-t-full"></div>}
            </button>
          </div>

          {/* Tab 1: Custos Fixos & Variáveis */}
          {activeTab === 'expenses' ? (
            <MonthlyExpensesManager
              transactions={transactions}
              categories={categories}
              totalIncome={stats.periodIncome}
              externalSelectedMonth={selectedMonth}
              onSaveExpense={handleSaveExpense}
              onDeleteTransaction={handleDeleteTransaction}
              onToggleStatus={handleToggleStatus}
              onAddCategory={(newCat) => setCategories(prev => [...prev.filter(c => c.id !== newCat.id), newCat])}
              onUpdatePayment={handleUpdatePayment}
              hideProjectBreakdown={true}
            />
          ) : activeTab === 'transactions' ? (
            <div>
              {/* Barra de Busca, Filtro de Tipo e Resumo do Extrato */}
              <div className="p-6 sm:p-8 border-b border-slate-100 bg-slate-50/40 space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="relative w-full lg:max-w-md">
                    <Search className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400" size={20} />
                    <input 
                      type="text" 
                      placeholder="Buscar transações..." 
                      className="w-full pl-14 pr-6 py-3.5 bg-white border-2 border-slate-100 rounded-2xl focus:ring-4 focus:ring-emerald-50 focus:border-emerald-200 text-sm"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: 'all', label: 'Todas' },
                      { id: 'income', label: 'Entradas' },
                      { id: 'expense', label: 'Saídas' }
                    ].map(btn => (
                      <button
                        key={btn.id}
                        type="button"
                        onClick={() => setFilterType(btn.id as 'all' | 'income' | 'expense')}
                        className={cn(
                          "px-4 py-2 rounded-xl text-xs font-black transition-all border",
                          filterType === btn.id
                            ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                        )}
                      >
                        {btn.label}
                      </button>
                    ))}
                    <div className="h-5 w-px bg-slate-200 mx-1 hidden sm:block" />
                    <button
                      type="button"
                      onClick={() => setFilterStatus(prev => prev === 'pending' ? 'all' : 'pending')}
                      className={cn(
                        "px-4 py-2 rounded-xl text-xs font-black transition-all border",
                        filterStatus === 'pending'
                          ? "bg-amber-500 text-white border-amber-500 shadow-sm"
                          : "bg-white text-amber-700 border-amber-200 hover:bg-amber-50"
                      )}
                    >
                      Apenas Pendentes
                    </button>
                  </div>
                </div>

                {/* Resumo do Período Selecionado */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-white p-3.5 rounded-2xl border border-emerald-100">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 block">
                      Entradas ({selectedMonthLabel})
                    </span>
                    <span className="text-base font-black text-emerald-950 mt-0.5 block">
                      R$ {stats.periodIncome.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                    {stats.periodIncomeMzn > 0 && (
                      <span className="text-[10px] font-bold text-emerald-600 block">
                        🇲🇿 {stats.periodIncomeMzn.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} MT
                      </span>
                    )}
                  </div>

                  <div className="bg-white p-3.5 rounded-2xl border border-rose-100">
                    <span className="text-[10px] font-black uppercase tracking-wider text-rose-700 block">
                      Saídas Pagas
                    </span>
                    <span className="text-base font-black text-rose-950 mt-0.5 block">
                      R$ {stats.periodPaidExpense.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                    {stats.periodPaidExpenseMzn > 0 && (
                      <span className="text-[10px] font-bold text-emerald-600 block">
                        🇲🇿 {stats.periodPaidExpenseMzn.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} MT
                      </span>
                    )}
                  </div>

                  <div className="bg-white p-3.5 rounded-2xl border border-amber-100">
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 block">
                      Despesas Pendentes
                    </span>
                    <span className="text-base font-black text-amber-900 mt-0.5 block">
                      R$ {stats.periodPendingExpense.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  <div className="bg-slate-900 text-white p-3.5 rounded-2xl border border-slate-800">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-300 block">
                      Em Caixa no Período
                    </span>
                    <span className={cn(
                      "text-base font-black mt-0.5 block",
                      stats.periodBalance >= 0 ? "text-emerald-400" : "text-rose-300"
                    )}>
                      R$ {stats.periodBalance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>

                {/* Resumo Mensal (Todos os Meses) */}
                {stats.monthlyBreakdown.length > 0 && (
                  <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between">
                      <span className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
                        <Calendar size={14} className="text-emerald-600" />
                        Entradas e Saídas por Mês (Clique no mês para filtrar)
                      </span>
                      {selectedMonth !== 'all' && (
                        <button
                          type="button"
                          onClick={() => setSelectedMonth('all')}
                          className="text-[11px] font-black text-emerald-700 hover:text-emerald-900"
                        >
                          Ver Todos os Meses
                        </button>
                      )}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-100">
                            <th className="px-4 py-2.5">Mês</th>
                            <th className="px-4 py-2.5 text-right">Entradas</th>
                            <th className="px-4 py-2.5 text-right">Saídas Pagas</th>
                            <th className="px-4 py-2.5 text-right">Pendentes</th>
                            <th className="px-4 py-2.5 text-right">Saldo do Mês</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {stats.monthlyBreakdown.map(m => {
                            const isCurrent = selectedMonth === m.monthKey;
                            return (
                              <tr
                                key={m.monthKey}
                                onClick={() => setSelectedMonth(isCurrent ? 'all' : m.monthKey)}
                                className={cn(
                                  "cursor-pointer transition-colors",
                                  isCurrent ? "bg-emerald-50/70 font-bold" : "hover:bg-slate-50"
                                )}
                              >
                                <td className="px-4 py-2.5 font-black text-slate-900">{m.monthLabel}</td>
                                <td className="px-4 py-2.5 text-right font-bold text-emerald-700">
                                  R$ {m.income.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                  {m.incomeMzn > 0 && (
                                    <span className="block text-[10px] text-emerald-600">
                                      ({m.incomeMzn.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} MT)
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 text-right font-bold text-rose-600">
                                  R$ {m.paidExpense.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                  {m.paidExpenseMzn > 0 && (
                                    <span className="block text-[10px] text-slate-500">
                                      ({m.paidExpenseMzn.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} MT)
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 text-right font-bold text-amber-600">
                                  R$ {m.pendingExpense.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                </td>
                                <td className={cn(
                                  "px-4 py-2.5 text-right font-black",
                                  m.balance >= 0 ? "text-slate-900" : "text-rose-600"
                                )}>
                                  R$ {m.balance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
              
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/50 text-slate-400 text-[10px] uppercase font-black tracking-widest border-b border-slate-100">
                      <th className="px-6 py-5">Data / Status</th>
                      <th className="px-6 py-5">Descrição</th>
                      <th className="px-6 py-5">Tipo</th>
                      <th className="px-6 py-5 text-right">Valor</th>
                      <th className="px-6 py-5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {filteredTransactions.map(t => {
                      const category = categories.find(c => c.id === t.category_id);
                      return (
                        <tr key={t.id} className="hover:bg-slate-50/80 transition-all">
                          <td className="px-8 py-4">
                            <p className="text-xs font-black text-slate-900">
                              {t.date ? t.date.substring(0, 10).split('-').reverse().join('/') : '-'}
                            </p>
                            <p className={cn("text-[10px] font-bold uppercase", t.status === 'completed' ? "text-emerald-500" : "text-amber-500")}>
                              {t.status === 'completed' ? 'Efetivado' : 'Pendente'}
                            </p>
                          </td>
                          <td className="px-8 py-4">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-bold text-slate-900 uppercase text-sm">{t.description || 'Sem descrição'}</p>
                              {t.currency === 'MZN' && (
                                <span 
                                  className="px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0 inline-flex items-center gap-1"
                                  title={t.exchange_rate ? `Câmbio: 1 MZN = R$ ${t.exchange_rate.toFixed(4)}` : 'Moeda Moçambique'}
                                >
                                  🇲🇿 MZN
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-1 text-[10px] font-bold text-slate-400">
                              <span className={cn("w-2 h-2 rounded-full", category?.color || 'bg-slate-300')}></span>
                              {category?.name || (t.type === 'income' ? 'Repasse Financeiro' : 'Sem categoria')}
                            </div>
                          </td>
                          <td className="px-8 py-4">
                            <div className="flex flex-col gap-1">
                              <span className={cn(
                                "px-3 py-1 rounded-lg text-[10px] font-black uppercase w-fit border",
                                t.type === 'income' ? "bg-emerald-50 text-emerald-700 border-emerald-100" : "bg-rose-50 text-rose-700 border-rose-100"
                              )}>
                                {t.type === 'income' ? 'Repasse Recebido' : t.expense_type === 'fixed' ? 'Fixa' : 'Variável'}
                              </span>
                              {t.type === 'expense' && t.expense_type === 'fixed' && t.recurrence && t.recurrence !== 'none' && (
                                <span className="text-[9px] font-bold text-indigo-600 bg-indigo-50/80 px-2 py-0.5 rounded uppercase tracking-wider w-fit">
                                  {t.recurrence === 'monthly' ? 'Mensal' : 
                                   t.recurrence === 'bimonthly' ? 'Bimestral' :
                                   t.recurrence === 'quarterly' ? 'Trimestral' :
                                   t.recurrence === 'semiannual' ? 'Semestral' :
                                   t.recurrence === 'yearly' ? 'Anual' : t.recurrence}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-right">
                            {t.currency === 'MZN' ? (
                              <>
                                <p className="text-lg font-black text-emerald-700">
                                  {t.type === 'income' ? '+' : '-'} {(Number(t.original_amount ?? (t.exchange_rate ? t.amount / t.exchange_rate : t.amount)) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} MT
                                </p>
                                <p className="text-[11px] font-bold text-slate-500 mt-0.5" title={t.exchange_rate ? `Taxa: 1 MZN = R$ ${t.exchange_rate.toFixed(4)}` : undefined}>
                                  ~ R$ {(Number(t.amount) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                </p>
                              </>
                            ) : (
                              <p className={cn("text-lg font-black", t.type === 'income' ? "text-emerald-600" : "text-rose-600")}>
                                {t.type === 'income' ? '+' : '-'} R$ {(Number(t.amount) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                              </p>
                            )}
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(t.id, t.status)}
                                className={cn(
                                  "px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-colors cursor-pointer",
                                  t.status === 'pending'
                                    ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600"
                                    : "bg-slate-100 hover:bg-slate-200 text-slate-600 border-slate-200"
                                )}
                                title={t.status === 'pending' ? 'Confirmar / Efetivar lançamento' : 'Reabrir como pendente'}
                              >
                                {t.status === 'pending' ? 'Efetivar' : 'Efetivado'}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (await confirm({
                                    title: 'Excluir Lançamento',
                                    message: `Tem certeza que deseja excluir "${t.description}"?`,
                                    type: 'danger'
                                  })) {
                                    await handleDeleteTransaction(t.id);
                                  }
                                }}
                                className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                title="Excluir lançamento"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredTransactions.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-12 text-center text-slate-400 font-medium">Nenhuma transação encontrada.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="p-8">
              <NutritionPurchasingPlanner onRefreshFinance={fetchData} />
            </div>
          )}

        </div>

        <TransactionModal 
          isOpen={isTxModalOpen}
          onClose={() => setIsTxModalOpen(false)}
          onSave={handleSaveTransaction}
          categories={categories}
          defaultType="income"
          defaultModule="nutrition"
          lockModule
        />

        <ExpenseModal
          isOpen={isExpenseModalOpen}
          onClose={() => setIsExpenseModalOpen(false)}
          onSave={handleSaveExpense}
          categories={categories}
          defaultExpenseType={expenseModalType}
          defaultModule="nutrition"
          lockModule
          onAddCategory={(newCat) => setCategories(prev => [...prev.filter(c => c.id !== newCat.id), newCat])}
        />

        <ManageCostsAccessModal
          isOpen={isAccessModalOpen}
          onClose={() => setIsAccessModalOpen(false)}
          targetModule="nutrition"
        />

      </div>
    </CostsAccessGuard>
  );
}
