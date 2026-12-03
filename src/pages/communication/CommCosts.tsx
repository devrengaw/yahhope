import React, { useState, useEffect, useMemo } from 'react';
import { 
  DollarSign, 
  Plus, 
  TrendingUp, 
  TrendingDown, 
  Wallet, 
  Repeat, 
  Clock, 
  ShieldCheck, 
  MessageSquare,
  Sparkles,
  Layers,
  Search,
  Download
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cn } from '../../lib/utils';
import { MonthlyExpensesManager } from '../../components/admin/finance/MonthlyExpensesManager';
import { ExpenseModal, ExpensePayload } from '../../components/admin/finance/ExpenseModal';
import { ManageCostsAccessModal } from '../../components/admin/finance/ManageCostsAccessModal';
import { CostsAccessGuard } from '../../components/common/CostsAccessGuard';
import { useAuth } from '../../contexts/AuthContext';
import { Transaction, TransactionCategory } from '../admin/Finance';
import { getLocalCategories, fetchAndSyncCategories } from '../../services/financeCategoryService';
import { ensureCurrentMonthRecurringTransactions } from '../../services/financeTransactionService';

export function CommCosts() {
  const { user } = useAuth();
  const isMasterAdmin = user?.role === 'ADMIN' || user?.email?.toLowerCase() === 'contato@yahhope.com';

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<TransactionCategory[]>(getLocalCategories());
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [expenseModalType, setExpenseModalType] = useState<'fixed' | 'variable'>('fixed');
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);

  const fetchData = async () => {
    try {
      const [txRes, syncedCats] = await Promise.all([
        supabase.from('finance_transactions').select('*').eq('module', 'communication').order('date', { ascending: false }),
        fetchAndSyncCategories()
      ]);
      if (txRes.data) {
        const updated = await ensureCurrentMonthRecurringTransactions(txRes.data, 'communication');
        setTransactions(updated);
      }
      if (syncedCats) setCategories(syncedCats);
    } catch (e) {
      console.error('Erro ao carregar finanças de comunicação:', e);
    }
  };

  useEffect(() => {
    fetchData();

    const channel = supabase.channel('comm-finance-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_transactions', filter: 'module=eq.communication' }, () => fetchData())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const stats = useMemo(() => {
    const allIncomes = transactions.filter(t => t.type === 'income' && t.status === 'completed');
    const allExpenses = transactions.filter(t => t.type === 'expense');
    const fixedExpenses = allExpenses.filter(t => t.expense_type === 'fixed');
    const variableExpenses = allExpenses.filter(t => t.expense_type === 'variable');

    const totalIncome = allIncomes.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

    // Custo mensal estrutural deduplicado por template (evita multiplicar por N meses históricos)
    const latestFixedByTemplate = new Map<string, Transaction>();
    fixedExpenses.forEach(t => {
      const key = `${(t.description || '').trim().toLowerCase()}:::${(t.account || '').trim().toLowerCase()}`;
      const existing = latestFixedByTemplate.get(key);
      if (!existing || (t.date || '') > (existing.date || '')) {
        latestFixedByTemplate.set(key, t);
      }
    });
    const monthlyEquivalentFixed = Array.from(latestFixedByTemplate.values()).reduce(
      (acc, t) => acc + (Number(t.amount) || 0),
      0
    );

    const totalVariable = variableExpenses.reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
    const totalCompletedExpenses = allExpenses
      .filter(t => t.status === 'completed')
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
    const totalExpense = totalCompletedExpenses;
    const totalBalance = totalIncome - totalCompletedExpenses;

    return {
      totalIncome,
      totalFixed: monthlyEquivalentFixed,
      totalVariable,
      totalExpense,
      totalBalance,
      incomeCount: allIncomes.length,
      fixedCount: latestFixedByTemplate.size,
      variableCount: variableExpenses.length
    };
  }, [transactions]);

  const handleSaveExpense = async (newExpense: ExpensePayload) => {
    try {
      const payload: any = {
        description: newExpense.description,
        amount: newExpense.amount,
        type: newExpense.type,
        category_id: newExpense.category_id,
        date: newExpense.date,
        status: newExpense.status,
        account: newExpense.account,
        expense_type: newExpense.expense_type,
        recurrence: newExpense.recurrence,
        module: 'communication',
        notes: newExpense.notes
      };

      let { data, error } = await supabase.from('finance_transactions').insert([{
        ...payload,
        currency: newExpense.currency || 'BRL',
        original_amount: newExpense.original_amount,
        exchange_rate: newExpense.exchange_rate
      }]).select();

      if (error && error.message?.includes('column')) {
        const retry = await supabase.from('finance_transactions').insert([payload]).select();
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;
      if (data && data[0]) {
        const savedTx: Transaction = {
          ...(data[0] as Transaction),
          currency: newExpense.currency || 'BRL',
          original_amount: newExpense.original_amount,
          exchange_rate: newExpense.exchange_rate
        };
        setTransactions(prev => [savedTx, ...prev]);
      }
    } catch (e) {
      console.warn('Erro ao salvar no Supabase, adicionando localmente:', e);
      const localTx: Transaction = {
        id: 'tx_comm_' + Math.random().toString(36).substring(2, 9),
        description: newExpense.description,
        amount: newExpense.amount,
        type: newExpense.type,
        category_id: newExpense.category_id,
        date: newExpense.date,
        status: newExpense.status,
        account: newExpense.account,
        expense_type: newExpense.expense_type,
        recurrence: newExpense.recurrence,
        module: 'communication',
        notes: newExpense.notes,
        currency: newExpense.currency || 'BRL',
        original_amount: newExpense.original_amount,
        exchange_rate: newExpense.exchange_rate
      };
      setTransactions(prev => [localTx, ...prev]);
    }
  };

  const handleDeleteTransaction = async (id: string) => {
    try {
      await supabase.from('finance_transactions').delete().eq('id', id);
      setTransactions(prev => prev.filter(t => t.id !== id));
    } catch (e) {
      setTransactions(prev => prev.filter(t => t.id !== id));
    }
  };

  const handleToggleStatus = async (id: string, currentStatus: 'completed' | 'pending') => {
    const nextStatus = currentStatus === 'completed' ? 'pending' : 'completed';
    try {
      await supabase.from('finance_transactions').update({ status: nextStatus }).eq('id', id);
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
      const payload: any = {
        ...(updates.status ? { status: updates.status } : {}),
        ...(updates.amount !== undefined ? { amount: updates.amount } : {}),
        ...(updates.currency ? { currency: updates.currency } : {}),
        ...(updates.date ? { date: updates.date } : {}),
        ...(updates.notes !== undefined ? { notes: updates.notes } : {}),
        ...(updates.category_id !== undefined ? { category_id: updates.category_id } : {}),
        ...(updates.description ? { description: updates.description } : {})
      };

      let { error } = await supabase.from('finance_transactions').update({
        ...payload,
        ...(updates.original_amount !== undefined ? { original_amount: updates.original_amount } : {}),
        ...(updates.exchange_rate !== undefined ? { exchange_rate: updates.exchange_rate } : {})
      }).eq('id', id);

      if (error && error.message?.includes('column')) {
        await supabase.from('finance_transactions').update(payload).eq('id', id);
      }

      setTransactions(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));
    } catch (e) {
      console.error('Error updating payment in CommCosts:', e);
      setTransactions(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));
    }
  };

  return (
    <CostsAccessGuard module="communication">
      <div className="space-y-8 animate-in fade-in duration-700">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-purple-100 text-purple-800 border border-purple-200">
                Comunicação & Mídia
              </span>
              <span className="text-xs text-slate-400 font-bold">• Conectado ao Financeiro Global</span>
            </div>
            <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-3">
              <div className="p-2 bg-purple-600 text-white rounded-xl shadow-md shadow-purple-600/20">
                <DollarSign size={24} />
              </div>
              Custos Fixos & Variados da Comunicação
            </h1>
            <p className="text-slate-500 mt-1 font-medium text-sm">
              Controle orçamentário de softwares de e-mail, servidores de mídia, tráfego pago e produção de conteúdo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            {/* Botão de Controle de Acesso para Super Admin */}
            {isMasterAdmin && (
              <button
                onClick={() => setIsAccessModalOpen(true)}
                className="flex items-center gap-1.5 px-4 py-3 bg-white border-2 border-purple-100 hover:border-purple-300 text-purple-800 rounded-2xl font-bold text-xs shadow-sm hover:bg-purple-50/50 transition-all active:scale-95"
                title="Configurar colaboradores que podem ver os custos"
              >
                <ShieldCheck size={16} className="text-purple-600" />
                Quem Tem Acesso
              </button>
            )}

            <button 
              onClick={() => { setExpenseModalType('fixed'); setIsExpenseModalOpen(true); }}
              className="flex-1 md:flex-none flex items-center justify-center gap-2 px-6 py-3 bg-purple-600 text-white rounded-2xl font-bold text-sm shadow-xl shadow-purple-600/20 hover:bg-purple-700 transition-all active:scale-95"
            >
              <Plus size={20} />
              Novo Gasto Comunicação
            </button>
          </div>
        </div>

        {/* Stats Cards de Comunicação (4 Colunas: Repasses, Fixos, Variáveis, Saldo/Total) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          
          <div className="bg-white p-6 rounded-3xl border border-emerald-100 shadow-xl shadow-emerald-50/40">
            <div className="flex justify-between items-start mb-3">
              <div className="p-3 bg-emerald-50 rounded-2xl text-emerald-600">
                <TrendingUp size={22} />
              </div>
              <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 font-black text-[10px] rounded-lg uppercase tracking-wider">
                {stats.incomeCount} repasses
              </span>
            </div>
            <p className="text-slate-400 text-xs font-bold uppercase tracking-widest">Valor Repassado (Setor)</p>
            <p className="text-2xl font-black text-slate-900 mt-1">
              R$ {stats.totalIncome.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </p>
            <p className="text-[11px] text-slate-400 font-bold mt-2">
              Recursos recebidos do Caixa Central
            </p>
          </div>

          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-xl shadow-slate-200/40">
            <div className="flex justify-between items-start mb-3">
              <div className="p-3 bg-indigo-50 rounded-2xl text-indigo-600">
                <Repeat size={22} />
              </div>
              <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 font-black text-[10px] rounded-lg uppercase tracking-wider">
                {stats.fixedCount} itens fixos
              </span>
            </div>
            <p className="text-slate-400 text-xs font-bold uppercase tracking-widest">Custos Fixos Mensais</p>
            <p className="text-2xl font-black text-slate-900 mt-1">
              R$ {stats.totalFixed.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </p>
            <p className="text-[11px] text-slate-400 font-bold mt-2">
              Softwares, servidores e assinaturas
            </p>
          </div>

          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-xl shadow-slate-200/40">
            <div className="flex justify-between items-start mb-3">
              <div className="p-3 bg-rose-50 rounded-2xl text-rose-600">
                <Clock size={22} />
              </div>
              <span className="px-2.5 py-1 bg-rose-50 text-rose-700 font-black text-[10px] rounded-lg uppercase tracking-wider">
                {stats.variableCount} itens variáveis
              </span>
            </div>
            <p className="text-slate-400 text-xs font-bold uppercase tracking-widest">Gastos Variáveis</p>
            <p className="text-2xl font-black text-rose-600 mt-1">
              R$ {stats.totalVariable.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </p>
            <p className="text-[11px] text-slate-400 font-bold mt-2">
              Tráfego pago, gráfica e campanhas
            </p>
          </div>

          <div className="bg-slate-900 p-6 rounded-3xl shadow-xl shadow-slate-200 text-white relative overflow-hidden group">
            <div className="relative z-10">
              <div className="flex justify-between items-start mb-3">
                <div className="p-3 bg-white/10 rounded-2xl text-purple-400">
                  <Wallet size={22} />
                </div>
                <span className={cn(
                  "px-2.5 py-1 font-bold text-[10px] rounded-lg uppercase tracking-wider",
                  stats.totalBalance >= 0 ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
                )}>
                  Saldo: R$ {stats.totalBalance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <p className="text-slate-400 text-xs font-bold uppercase tracking-widest">Custo Total de Comunicação</p>
              <p className="text-2xl font-black text-white mt-1">
                R$ {stats.totalExpense.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-slate-400 font-bold mt-2">
                Comprometimento orçamentário do setor
              </p>
            </div>
            <div className="absolute top-0 right-0 w-28 h-28 bg-purple-500/10 rounded-full -mr-12 -mt-12 blur-2xl group-hover:bg-purple-500/20 transition-all"></div>
          </div>

        </div>

        {/* Gerenciador de Custos Segregados */}
        <div className="bg-white rounded-[2.5rem] border border-slate-100 shadow-2xl shadow-slate-200/50 overflow-hidden">
          <div className="p-6 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
            <h3 className="text-base font-black text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <Repeat size={18} className="text-purple-600" />
              Lançamentos de Custos Fixos & Variáveis
            </h3>
            <span className="text-xs font-bold text-slate-500">
              {transactions.length} registros no setor
            </span>
          </div>

          <MonthlyExpensesManager
            transactions={transactions}
            categories={categories}
            totalIncome={stats.totalIncome}
            onSaveExpense={handleSaveExpense}
            onDeleteTransaction={handleDeleteTransaction}
            onToggleStatus={handleToggleStatus}
            onAddCategory={(newCat) => setCategories(prev => [...prev.filter(c => c.id !== newCat.id), newCat])}
            onUpdatePayment={handleUpdatePayment}
          />
        </div>

        {/* Modais */}
        <ExpenseModal
          isOpen={isExpenseModalOpen}
          onClose={() => setIsExpenseModalOpen(false)}
          onSave={handleSaveExpense}
          categories={categories}
          defaultExpenseType={expenseModalType}
          onAddCategory={(newCat) => setCategories(prev => [...prev.filter(c => c.id !== newCat.id), newCat])}
        />

        <ManageCostsAccessModal
          isOpen={isAccessModalOpen}
          onClose={() => setIsAccessModalOpen(false)}
          targetModule="communication"
        />

      </div>
    </CostsAccessGuard>
  );
}
