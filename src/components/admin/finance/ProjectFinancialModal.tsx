import React, { useMemo, useState } from 'react';
import {
  X,
  Send,
  TrendingUp,
  TrendingDown,
  Wallet,
  Plus,
  CheckCircle2,
  Clock,
  ArrowDownLeft,
  ArrowUpRight,
  Trash2,
  Edit2
} from 'lucide-react';
import { Transaction, TransactionCategory } from '../../../pages/admin/Finance';
import {
  isInternalRepasseTransaction,
  isProjectOwnIncomeTransaction
} from '../../../services/financeTransactionService';
import { cn } from '../../../lib/utils';

interface ProjectFinancialModalProps {
  isOpen: boolean;
  onClose: () => void;
  moduleKey: string;
  projectName: string;
  selectedMonth: string;
  transactions: Transaction[];
  categories: TransactionCategory[];
  onQuickRepasse: (moduleKey: string) => void;
  onQuickProjectIncome: (moduleKey: string) => void;
  onQuickProjectExpense: (moduleKey: string) => void;
  onEditTransaction?: (tx: Transaction) => void;
  onToggleStatus?: (id: string, currentStatus: 'pending' | 'completed') => void;
  onDeleteTransaction?: (id: string) => void;
}

export function ProjectFinancialModal({
  isOpen,
  onClose,
  moduleKey,
  projectName,
  selectedMonth,
  transactions,
  categories,
  onQuickRepasse,
  onQuickProjectIncome,
  onQuickProjectExpense,
  onEditTransaction,
  onToggleStatus,
  onDeleteTransaction
}: ProjectFinancialModalProps) {
  const [filterKind, setFilterKind] = useState<'all' | 'repasse' | 'own_income' | 'expense'>('all');

  const formatBrl = (val: number) =>
    `R$ ${val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const data = useMemo(() => {
    const modLower = moduleKey.toLowerCase();
    const nameLower = projectName.toLowerCase();

    const belongsToProject = (t: Transaction) => {
      const m = (t.module || '').toLowerCase();
      const d = (t.description || '').toLowerCase();
      if (m === modLower) return true;
      if (isInternalRepasseTransaction(t) && d.includes(nameLower)) return true;
      if (t.type === 'expense' && modLower !== 'nutrition' && modLower !== 'communication' && d.includes(nameLower)) {
        return true;
      }
      return false;
    };

    const matchesPeriod = (dateStr?: string) => {
      if (selectedMonth === 'all') return true;
      return (dateStr || '').substring(0, 7) === selectedMonth;
    };

    const matchesUpToPeriod = (dateStr?: string) => {
      if (selectedMonth === 'all') return true;
      const key = (dateStr || '').substring(0, 7);
      return !key || key <= selectedMonth;
    };

    const allProjectTxs = transactions.filter(belongsToProject);
    const periodTxs = allProjectTxs.filter(t => matchesPeriod(t.date));

    const periodRepasses = periodTxs
      .filter(t => isInternalRepasseTransaction(t))
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

    const periodOwnIncomes = periodTxs
      .filter(t => isProjectOwnIncomeTransaction(t) && t.status === 'completed')
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

    const periodPaidExpenses = periodTxs
      .filter(t => t.type === 'expense' && t.status === 'completed')
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

    const periodPendingExpenses = periodTxs
      .filter(t => t.type === 'expense' && t.status === 'pending')
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

    const cumRepasses = allProjectTxs
      .filter(t => isInternalRepasseTransaction(t) && matchesUpToPeriod(t.date))
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

    const cumOwnIncomes = allProjectTxs
      .filter(t => isProjectOwnIncomeTransaction(t) && t.status === 'completed' && matchesUpToPeriod(t.date))
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

    const cumPaidExpenses = allProjectTxs
      .filter(t => t.type === 'expense' && t.status === 'completed' && matchesUpToPeriod(t.date))
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

    const accumulatedBalance = cumRepasses + cumOwnIncomes - cumPaidExpenses;
    const periodBalance = periodRepasses + periodOwnIncomes - periodPaidExpenses;

    const filteredRows = periodTxs.filter(t => {
      if (filterKind === 'repasse') return isInternalRepasseTransaction(t);
      if (filterKind === 'own_income') return isProjectOwnIncomeTransaction(t);
      if (filterKind === 'expense') return t.type === 'expense';
      return true;
    });

    return {
      periodRepasses,
      periodOwnIncomes,
      periodPaidExpenses,
      periodPendingExpenses,
      accumulatedBalance,
      periodBalance,
      filteredRows,
      totalCount: periodTxs.length
    };
  }, [transactions, moduleKey, projectName, selectedMonth, filterKind]);

  if (!isOpen) return null;

  const getCategoryName = (catId?: string) => {
    if (!catId) return 'Geral';
    return categories.find(c => c.id === catId)?.name || 'Geral';
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
      <div className="bg-white rounded-[2rem] w-full max-w-4xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-6 sm:p-7 border-b border-slate-100 flex items-start justify-between gap-4 bg-slate-50/70">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                Extrato do Projeto
              </span>
              <span className="text-xs font-bold text-slate-400">
                {selectedMonth === 'all' ? 'Todo o Histórico' : `Período: ${selectedMonth}`}
              </span>
            </div>
            <h2 className="text-2xl font-black text-slate-900 mt-1">{projectName}</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-white rounded-full transition-colors cursor-pointer"
          >
            <X size={22} />
          </button>
        </div>

        {/* KPIs do Projeto */}
        <div className="p-6 border-b border-slate-100 space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-100">
              <div className="flex items-center gap-1.5 text-[11px] font-black uppercase text-indigo-700">
                <Send size={13} />
                Repasses Recebidos
              </div>
              <p className="text-xl font-black text-indigo-950 mt-1">{formatBrl(data.periodRepasses)}</p>
              <p className="text-[11px] text-indigo-600/80 font-medium mt-0.5">Enviados do Caixa Geral</p>
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-100">
              <div className="flex items-center gap-1.5 text-[11px] font-black uppercase text-emerald-700">
                <TrendingUp size={13} />
                Entradas Próprias
              </div>
              <p className="text-xl font-black text-emerald-950 mt-1">{formatBrl(data.periodOwnIncomes)}</p>
              <p className="text-[11px] text-emerald-600/80 font-medium mt-0.5">Receita direta do projeto</p>
            </div>

            <div className="p-4 rounded-2xl bg-rose-50/70 border border-rose-100">
              <div className="flex items-center gap-1.5 text-[11px] font-black uppercase text-rose-700">
                <TrendingDown size={13} />
                Gastos do Projeto
              </div>
              <p className="text-xl font-black text-rose-950 mt-1">{formatBrl(data.periodPaidExpenses)}</p>
              <p className="text-[11px] text-rose-600/80 font-medium mt-0.5">
                {data.periodPendingExpenses > 0
                  ? `+ ${formatBrl(data.periodPendingExpenses)} pendentes`
                  : 'Pagos no período'}
              </p>
            </div>

            <div className={cn(
              'p-4 rounded-2xl border',
              data.accumulatedBalance >= 0
                ? 'bg-slate-900 text-white border-slate-800'
                : 'bg-amber-50 text-amber-950 border-amber-200'
            )}>
              <div className={cn(
                'flex items-center gap-1.5 text-[11px] font-black uppercase',
                data.accumulatedBalance >= 0 ? 'text-emerald-400' : 'text-amber-700'
              )}>
                <Wallet size={13} />
                Saldo no Projeto
              </div>
              <p className="text-xl font-black mt-1">{formatBrl(data.accumulatedBalance)}</p>
              <p className={cn(
                'text-[11px] font-medium mt-0.5',
                data.accumulatedBalance >= 0 ? 'text-slate-400' : 'text-amber-700/80'
              )}>
                Mês: {data.periodBalance >= 0 ? '+' : ''}{formatBrl(data.periodBalance)}
              </p>
            </div>
          </div>

          {/* Ações Rápidas + Filtros */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onQuickRepasse(moduleKey)}
                className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
              >
                <Send size={13} />
                Novo Repasse
              </button>
              <button
                type="button"
                onClick={() => onQuickProjectIncome(moduleKey)}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
              >
                <Plus size={14} />
                Entrada Própria
              </button>
              <button
                type="button"
                onClick={() => onQuickProjectExpense(moduleKey)}
                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
              >
                <Plus size={14} />
                Gasto do Projeto
              </button>
            </div>

            <div className="flex items-center bg-slate-100 p-1 rounded-xl gap-1">
              {[
                { id: 'all', label: `Tudo (${data.totalCount})` },
                { id: 'repasse', label: 'Repasses' },
                { id: 'own_income', label: 'Entradas Próprias' },
                { id: 'expense', label: 'Gastos' }
              ].map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterKind(tab.id as any)}
                  className={cn(
                    'px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer',
                    filterKind === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Lista de Movimentações */}
        <div className="flex-1 overflow-y-auto p-6">
          {data.filteredRows.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <p className="font-bold text-slate-600">Nenhuma movimentação encontrada neste filtro.</p>
              <p className="text-xs mt-1">Use os botões acima para registrar um repasse, entrada própria ou gasto deste projeto.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {data.filteredRows.map(tx => {
                const isRepasse = isInternalRepasseTransaction(tx);
                const isOwnIncome = isProjectOwnIncomeTransaction(tx);
                const isExpense = tx.type === 'expense';
                return (
                  <div
                    key={tx.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl border border-slate-100 hover:border-slate-200 hover:bg-slate-50/60 transition-all"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className={cn(
                        'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5',
                        isRepasse
                          ? 'bg-indigo-100 text-indigo-600'
                          : isOwnIncome
                          ? 'bg-emerald-100 text-emerald-600'
                          : 'bg-rose-100 text-rose-600'
                      )}>
                        {isExpense ? <ArrowUpRight size={17} /> : <ArrowDownLeft size={17} />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-slate-900 truncate">{tx.description}</p>
                          <span className={cn(
                            'text-[10px] font-black uppercase px-2 py-0.5 rounded-full',
                            isRepasse
                              ? 'bg-indigo-50 text-indigo-700'
                              : isOwnIncome
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          )}>
                            {isRepasse ? 'Repasse' : isOwnIncome ? 'Entrada Própria' : 'Gasto'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                          <span>{(tx.date || '').substring(0, 10).split('-').reverse().join('/')}</span>
                          <span>•</span>
                          <span>{getCategoryName(tx.category_id)}</span>
                          <span>•</span>
                          <span>{tx.account}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className="text-right">
                        <p className={cn(
                          'text-sm font-black',
                          isExpense ? 'text-rose-600' : isRepasse ? 'text-indigo-700' : 'text-emerald-600'
                        )}>
                          {isExpense ? '-' : '+'} {formatBrl(Number(tx.amount) || 0)}
                        </p>
                        {tx.currency === 'MZN' && tx.original_amount ? (
                          <p className="text-[10px] font-bold text-slate-400">
                            {Number(tx.original_amount).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} MT
                          </p>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1">
                        {onToggleStatus && (
                          <button
                            type="button"
                            onClick={() => onToggleStatus(tx.id, tx.status)}
                            className={cn(
                              'p-1.5 rounded-lg transition-colors cursor-pointer',
                              tx.status === 'completed'
                                ? 'text-emerald-600 bg-emerald-50 hover:bg-emerald-100'
                                : 'text-amber-600 bg-amber-50 hover:bg-amber-100'
                            )}
                            title={tx.status === 'completed' ? 'Confirmado (clique para pendente)' : 'Pendente (clique para confirmar)'}
                          >
                            {tx.status === 'completed' ? <CheckCircle2 size={15} /> : <Clock size={15} />}
                          </button>
                        )}
                        {onEditTransaction && !isRepasse && (
                          <button
                            type="button"
                            onClick={() => onEditTransaction(tx)}
                            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                            title="Editar lançamento"
                          >
                            <Edit2 size={15} />
                          </button>
                        )}
                        {onDeleteTransaction && (
                          <button
                            type="button"
                            onClick={() => onDeleteTransaction(tx.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            title="Excluir lançamento"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
