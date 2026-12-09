import React, { useState } from 'react';
import { 
  X, 
  Layers, 
  Calendar, 
  DollarSign, 
  Clock, 
  CheckCircle2, 
  Building2, 
  AlertCircle,
  Repeat,
  Plus
} from 'lucide-react';
import { TransactionCategory } from '../../../pages/admin/Finance';
import { Project } from '../../../lib/mockData';
import { CategorySelectWithCreate } from './CategorySelectWithCreate';
import { getMznToBrlRate, ExchangeRateResult } from '../../../services/currencyService';
import { buildSafeMonthDate, getLocalMonthKey } from '../../../services/financeTransactionService';
import { RefreshCw, Globe, ArrowRightLeft, FolderKanban } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { PaymentAccount, getLocalPaymentAccounts, savePaymentAccount } from '../../../services/paymentAccountService';

export type RecurrenceType = 'monthly' | 'bimonthly' | 'quarterly' | 'semiannual' | 'yearly' | 'none';

export interface ExpensePayload {
  description: string;
  amount: number;
  type: 'expense';
  category_id: string;
  date: string;
  status: 'pending' | 'completed';
  account: string;
  expense_type: 'fixed' | 'variable';
  recurrence: RecurrenceType;
  due_day?: number;
  department?: string;
  notes?: string;
  module?: string;
  currency?: 'BRL' | 'MZN';
  original_amount?: number;
  exchange_rate?: number;
}

interface ExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (expense: ExpensePayload) => Promise<void> | void;
  categories: TransactionCategory[];
  defaultExpenseType?: 'fixed' | 'variable';
  onAddCategory?: (category: TransactionCategory) => void;
  paymentAccounts?: PaymentAccount[];
  onAddPaymentAccount?: (account: PaymentAccount) => void;
  projects?: Project[];
  defaultModule?: string;
  lockModule?: boolean;
  defaultMonth?: string;
}

const EXPENSE_MONTH_NAMES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

function formatExpenseMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${EXPENSE_MONTH_NAMES_PT[m - 1]} de ${y}`;
}

export function ExpenseModal({
  isOpen,
  onClose,
  onSave,
  categories,
  defaultExpenseType = 'fixed',
  onAddCategory,
  paymentAccounts,
  onAddPaymentAccount,
  projects = [],
  defaultModule = 'global',
  lockModule = false,
  defaultMonth
}: ExpenseModalProps) {
  const [expenseType, setExpenseType] = useState<'fixed' | 'variable'>(defaultExpenseType);
  const [selectedModule, setSelectedModule] = useState<string>(defaultModule);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [amountBrl, setAmountBrl] = useState('');
  const [isCustomBrl, setIsCustomBrl] = useState(false);
  const [currency, setCurrency] = useState<'BRL' | 'MZN'>('BRL');
  const [exchangeRate, setExchangeRate] = useState<number>(0.08103);
  const [rateInfo, setRateInfo] = useState<ExchangeRateResult | null>(null);
  const [isLoadingRate, setIsLoadingRate] = useState(false);
  const [isEditingRate, setIsEditingRate] = useState(false);
  const [customRateInput, setCustomRateInput] = useState('0.0810');
  const [categoryId, setCategoryId] = useState('');
  const [localCategories, setLocalCategories] = useState<TransactionCategory[]>(categories);

  React.useEffect(() => {
    setLocalCategories(categories);
  }, [categories]);

  // Consulta a cotação oficial em tempo real de MZN para BRL ao abrir o modal
  React.useEffect(() => {
    if (isOpen) {
      setIsLoadingRate(true);
      getMznToBrlRate()
        .then(info => {
          setRateInfo(info);
          if (!isCustomBrl) {
            setExchangeRate(info.rate);
            setCustomRateInput(info.rate.toFixed(4));
          }
        })
        .catch(err => console.warn('Erro ao obter cotação:', err))
        .finally(() => setIsLoadingRate(false));
    }
  }, [isOpen]);

  const handleRefreshRate = async () => {
    setIsLoadingRate(true);
    try {
      const info = await getMznToBrlRate(true);
      setRateInfo(info);
      setExchangeRate(info.rate);
      setCustomRateInput(info.rate.toFixed(4));
      setIsEditingRate(false);
      setIsCustomBrl(false);
      const raw = parseFloat(amount);
      if (!isNaN(raw) && raw > 0) {
        setAmountBrl((raw * info.rate).toFixed(2));
      }
    } finally {
      setIsLoadingRate(false);
    }
  };

  const handleApplyCustomRate = () => {
    const val = parseFloat(customRateInput.replace(',', '.'));
    if (!isNaN(val) && val > 0) {
      setExchangeRate(val);
      setIsCustomBrl(false);
      const raw = parseFloat(amount);
      if (!isNaN(raw) && raw > 0) {
        setAmountBrl((raw * val).toFixed(2));
      }
      setIsEditingRate(false);
    }
  };

  const handleMznAmountChange = (val: string) => {
    setAmount(val);
    const numMzn = parseFloat(val);
    if (!isNaN(numMzn) && numMzn > 0) {
      if (isCustomBrl && parseFloat(amountBrl) > 0) {
        const newRate = parseFloat(amountBrl) / numMzn;
        setExchangeRate(newRate);
        setCustomRateInput(newRate.toFixed(4));
      } else {
        setAmountBrl((numMzn * exchangeRate).toFixed(2));
      }
    } else if (!isCustomBrl) {
      setAmountBrl('');
    }
  };

  const handleConvertedBrlChange = (val: string) => {
    setAmountBrl(val);
    setIsCustomBrl(true);
    const numBrl = parseFloat(val);
    const numMzn = parseFloat(amount);
    if (!isNaN(numBrl) && numBrl > 0 && !isNaN(numMzn) && numMzn > 0) {
      const newRate = numBrl / numMzn;
      setExchangeRate(newRate);
      setCustomRateInput(newRate.toFixed(4));
    }
  };

  const handleCategoryCreated = (newCat: TransactionCategory) => {
    setLocalCategories(prev => {
      if (prev.some(c => c.id === newCat.id)) return prev;
      return [...prev, newCat];
    });
    setCategoryId(newCat.id);
    onAddCategory?.(newCat);
  };
  const currentMonthKey = getLocalMonthKey();
  const [competenceMonth, setCompetenceMonth] = useState(currentMonthKey);
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [dueDay, setDueDay] = useState(10);
  const [recurrence, setRecurrence] = useState<RecurrenceType>('monthly');
  const [account, setAccount] = useState('Conta Principal');
  const [localAccounts, setLocalAccounts] = useState<PaymentAccount[]>(paymentAccounts || getLocalPaymentAccounts());
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);
  const [newAccountName, setNewAccountName] = useState('');

  React.useEffect(() => {
    if (paymentAccounts && paymentAccounts.length > 0) {
      setLocalAccounts(paymentAccounts);
    } else {
      setLocalAccounts(getLocalPaymentAccounts());
    }
  }, [paymentAccounts, isOpen]);

  const handleCreateAccount = () => {
    if (!newAccountName.trim()) return;
    const newAcc: PaymentAccount = {
      id: `acc_${Date.now()}`,
      name: newAccountName.trim(),
      description: 'Conta criada manualmente',
      project_id: 'global'
    };
    const updated = savePaymentAccount(newAcc);
    setLocalAccounts(updated);
    setAccount(newAcc.name);
    onAddPaymentAccount?.(newAcc);
    setNewAccountName('');
    setIsCreatingAccount(false);
  };
  const [status, setStatus] = useState<'pending' | 'completed'>('completed');
  const [department, setDepartment] = useState('Operações & Nutrição');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sincroniza tipo inicial, módulo, mês de competência e categoria quando modal abre
  React.useEffect(() => {
    if (isOpen) {
      const targetMonth = defaultMonth && defaultMonth !== 'all' ? defaultMonth : currentMonthKey;
      setCompetenceMonth(targetMonth);
      setDate(
        targetMonth < currentMonthKey
          ? buildSafeMonthDate(targetMonth, 28)
          : new Date().toISOString().split('T')[0]
      );
      setExpenseType(defaultExpenseType);
      setSelectedModule(defaultModule || 'global');
      if (defaultExpenseType === 'fixed') {
        setRecurrence('monthly');
      } else {
        setRecurrence('none');
      }
      const expCats = (localCategories.length > 0 ? localCategories : categories).filter(c => c.type === 'expense');
      if (!categoryId && expCats.length > 0) {
        setCategoryId(expCats[0].id);
      }
    }
  }, [isOpen, defaultExpenseType, defaultModule, defaultMonth, categories, localCategories]);

  if (!isOpen) return null;

  const expenseCategories = (localCategories.length > 0 ? localCategories : categories).filter(c => c.type === 'expense');

  // Amortização mensal estimada quando semestral/anual/etc.
  const getMonthlyAmortization = () => {
    const rawVal = parseFloat(amount);
    if (isNaN(rawVal) || rawVal <= 0) return null;
    const parsedBrl = parseFloat(amountBrl);
    const val = currency === 'MZN'
      ? (!isNaN(parsedBrl) && parsedBrl > 0 ? parsedBrl : rawVal * exchangeRate)
      : rawVal;
    if (recurrence === 'bimonthly') return val / 2;
    if (recurrence === 'quarterly') return val / 3;
    if (recurrence === 'semiannual') return val / 6;
    if (recurrence === 'yearly') return val / 12;
    return null;
  };
  const monthlyAmortization = getMonthlyAmortization();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      alert('Por favor, informe a descrição do gasto.');
      return;
    }
    if (!amount || parseFloat(amount) <= 0) {
      alert('Por favor, informe um valor válido para o gasto.');
      return;
    }
    const effectiveCatId = categoryId || expenseCategories[0]?.id || '';

    setIsSubmitting(true);
    try {
      const rawAmount = parseFloat(amount);
      const parsedBrl = parseFloat(amountBrl);
      const finalAmountInBrl = currency === 'MZN' 
        ? (!isNaN(parsedBrl) && parsedBrl > 0 ? Number(parsedBrl.toFixed(2)) : Number((rawAmount * exchangeRate).toFixed(2)))
        : rawAmount;
      const finalRate = currency === 'MZN' && rawAmount > 0 ? (finalAmountInBrl / rawAmount) : exchangeRate;

      const formattedOriginal = rawAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2 });
      const currencyNote = currency === 'MZN'
        ? `[Moçambique] Lançado em Meticais: ${formattedOriginal} MT | Convertido: R$ ${finalAmountInBrl.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} (Cotação aplicada: 1 MZN = R$ ${finalRate.toFixed(4)} • 1 BRL = ${(1 / (finalRate || 1)).toFixed(2)} MT).`
        : '';

      const safeDueDay = Math.min(Math.max(1, dueDay || 10), 31);
      const targetCompetence = competenceMonth || currentMonthKey;
      const safeDateStr = buildSafeMonthDate(targetCompetence, safeDueDay);

      const effectiveAccount = account || 'Conta Principal';
      const effectiveModule = selectedModule || 'global';

      await onSave({
        description: description + (currency === 'MZN' && !description.includes('MT') ? ` (${formattedOriginal} MT)` : ''),
        amount: finalAmountInBrl,
        type: 'expense',
        category_id: effectiveCatId,
        date: expenseType === 'fixed' && recurrence === 'monthly'
          ? safeDateStr
          : (date || new Date().toISOString().split('T')[0]),
        status,
        account: effectiveAccount,
        expense_type: expenseType,
        recurrence: expenseType === 'fixed' ? recurrence : 'none',
        due_day: expenseType === 'fixed' && recurrence === 'monthly' ? safeDueDay : undefined,
        department,
        notes: notes ? `${notes}\n${currencyNote}`.trim() : currencyNote || undefined,
        currency,
        original_amount: currency === 'MZN' ? rawAmount : undefined,
        exchange_rate: currency === 'MZN' ? finalRate : 1,
        module: effectiveModule
      });

      // Reset
      setDescription('');
      setAmount('');
      setAmountBrl('');
      setIsCustomBrl(false);
      setCategoryId('');
      setNotes('');
      onClose();
    } catch (err) {
      console.error(err);
      alert('Erro ao salvar despesa.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
      <div className="bg-white rounded-[2.5rem] w-full max-w-xl shadow-2xl overflow-hidden border border-slate-100 flex flex-col max-h-[92vh]">
        
        {/* Header */}
        <div className="p-8 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div>
            <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
              <span className="p-2 bg-rose-500 text-white rounded-xl shadow-md shadow-rose-500/20">
                <DollarSign size={20} />
              </span>
              Lançar Despesa
            </h2>
            <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mt-1">
              Classifique o tipo de gasto e a periodicidade do pagamento
            </p>
          </div>
          <button 
            onClick={onClose}
            className="p-2.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/50 rounded-2xl transition-all"
          >
            <X size={20} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-8 space-y-6 overflow-y-auto">
          
          {/* Seletor Fixo vs Variável */}
          <div className="grid grid-cols-2 gap-3 p-1.5 bg-slate-100 rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setExpenseType('fixed');
                setRecurrence('monthly');
              }}
              className={cn(
                "py-3 px-4 rounded-xl font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2",
                expenseType === 'fixed'
                  ? "bg-slate-900 text-white shadow-md shadow-slate-900/20"
                  : "text-slate-500 hover:text-slate-900"
              )}
            >
              <Repeat size={14} className={expenseType === 'fixed' ? "text-amber-400" : ""} />
              Gasto Fixo Recorrente
            </button>
            <button
              type="button"
              onClick={() => {
                setExpenseType('variable');
                setRecurrence('none');
              }}
              className={cn(
                "py-3 px-4 rounded-xl font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2",
                expenseType === 'variable'
                  ? "bg-rose-500 text-white shadow-md shadow-rose-500/20"
                  : "text-slate-500 hover:text-slate-900"
              )}
            >
              <Clock size={14} />
              Gasto Variável / Pontual
            </button>
          </div>

          {/* Opções de Periodicidade de Pagamento (Quando Gasto Fixo) */}
          {expenseType === 'fixed' && (
            <div className="space-y-2 p-4 bg-indigo-50/50 rounded-2xl border border-indigo-100/80 animate-in fade-in duration-300">
              <label className="block text-[11px] font-black uppercase tracking-wider text-indigo-950">
                Periodicidade do Pagamento
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {[
                  { key: 'monthly', label: 'Mensal', hint: '1x/mês' },
                  { key: 'bimonthly', label: 'Bimestral', hint: 'A cada 2m' },
                  { key: 'quarterly', label: 'Trimestral', hint: 'A cada 3m' },
                  { key: 'semiannual', label: 'Semestral', hint: 'A cada 6m' },
                  { key: 'yearly', label: 'Anual', hint: '1x/ano' },
                ].map(item => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setRecurrence(item.key as RecurrenceType)}
                    className={cn(
                      "py-2.5 px-2 rounded-xl text-xs font-bold transition-all flex flex-col items-center justify-center border",
                      recurrence === item.key
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-600/20"
                        : "bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-600"
                    )}
                  >
                    <span>{item.label}</span>
                    <span className={cn(
                      "text-[9px] font-medium mt-0.5",
                      recurrence === item.key ? "text-indigo-100" : "text-slate-400"
                    )}>
                      {item.hint}
                    </span>
                  </button>
                ))}
              </div>

              {monthlyAmortization !== null && (
                <div className="mt-2.5 pt-2 border-t border-indigo-100 flex items-center justify-between text-xs text-indigo-900 font-medium">
                  <span className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>
                    Custo mensal equivalente amortizado:
                  </span>
                  <strong className="font-black text-indigo-700">
                    ~ R$ {monthlyAmortization.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} / mês
                  </strong>
                </div>
              )}
            </div>
          )}

          {/* Dica descritiva do tipo */}
          <div className={cn(
            "p-3.5 rounded-2xl text-xs font-medium border",
            expenseType === 'fixed' 
              ? "bg-indigo-50/60 text-indigo-900 border-indigo-100" 
              : "bg-rose-50/60 text-rose-900 border-rose-100"
          )}>
            {expenseType === 'fixed' ? (
              <p>
                <strong>Compromisso Recorrente:</strong> Aluguéis, salários, energia, internet, licenças de software ou contratos com pagamentos mensais, semestrais ou anuais.
              </p>
            ) : (
              <p>
                <strong>Despesa Variável / Flutuante:</strong> Compras de urgência, manutenção pontual, medicamentos de emergência ou despesas operacionais pontuais deste período.
              </p>
            )}
          </div>

          {/* Campos Principais */}
          <div className="space-y-4">
            
            {/* Descrição */}
            <div>
              <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-2">
                Descrição do Gasto
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={expenseType === 'fixed' ? "Ex: Aluguel da Casa Nutri, Assinatura Servidor, Folha de Pessoal..." : "Ex: Insumos de emergência, conserto hidráulico..."}
                className="w-full border-2 border-slate-100 rounded-2xl px-4 py-3 text-sm font-bold focus:outline-none focus:ring-4 focus:ring-slate-500/5 focus:border-slate-300 transition-all"
                required
              />
            </div>

            {/* Moeda e Valor */}
            <div className="space-y-3">
              {/* Seletor de Moeda */}
              <div className="flex items-center justify-between">
                <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                  Moeda do Pagamento
                </label>
                <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setCurrency('BRL')}
                    className={cn(
                      "px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer",
                      currency === 'BRL' ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"
                    )}
                  >
                    <span>🇧🇷 BRL (R$)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrency('MZN')}
                    className={cn(
                      "px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer",
                      currency === 'MZN' ? "bg-emerald-600 text-white shadow-sm" : "text-slate-500 hover:text-slate-900"
                    )}
                  >
                    <span>🇲🇿 MZN (MT)</span>
                    <span className="text-[9px] bg-emerald-700/60 text-white px-1.5 py-0.2 rounded font-black">Moçambique</span>
                  </button>
                </div>
              </div>

              {/* Valor e Vencimento / Data */}
              <div className={cn("grid grid-cols-1 gap-4", currency === 'MZN' ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-2">
                    Valor ({currency === 'MZN' ? 'Meticais - MT' : 'Reais - R$'})
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">
                      {currency === 'MZN' ? 'MT' : 'R$'}
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={amount}
                      onChange={(e) => currency === 'MZN' ? handleMznAmountChange(e.target.value) : setAmount(e.target.value)}
                      placeholder={currency === 'MZN' ? "0,00 MT" : "0,00"}
                      className="w-full border-2 border-slate-100 rounded-2xl pl-14 pr-4 py-3 text-sm font-black text-slate-900 focus:outline-none focus:ring-4 focus:ring-slate-500/5 focus:border-slate-300 transition-all"
                      required
                    />
                  </div>
                </div>

                {currency === 'MZN' && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="block text-xs font-black uppercase tracking-wider text-emerald-800">
                        Valor em Reais (R$)
                      </label>
                      <span className="text-[9px] font-bold text-emerald-600">
                        {isCustomBrl ? 'Cotação manual' : 'Auto / Editável'}
                      </span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-emerald-600 font-bold text-sm">
                        R$
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={amountBrl}
                        onChange={(e) => handleConvertedBrlChange(e.target.value)}
                        placeholder="0,00"
                        className="w-full border-2 border-emerald-200 bg-emerald-50/40 rounded-2xl pl-12 pr-4 py-3 text-sm font-black text-emerald-950 focus:outline-none focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all"
                        required
                      />
                    </div>
                  </div>
                )}

                {expenseType === 'fixed' && recurrence === 'monthly' ? (
                  <div className="space-y-2.5">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                          Mês Inicial / Competência
                        </label>
                        {competenceMonth < currentMonthKey && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black uppercase">
                            Retroativa
                          </span>
                        )}
                      </div>
                      <select
                        value={competenceMonth}
                        onChange={(e) => setCompetenceMonth(e.target.value)}
                        className="w-full border-2 border-slate-100 rounded-2xl px-3 py-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-slate-300 bg-white"
                      >
                        {Array.from({ length: 13 }, (_, idx) => {
                          const [cy, cm] = currentMonthKey.split('-').map(Number);
                          const d = new Date(cy, cm - 1 - idx, 1);
                          const k = getLocalMonthKey(d);
                          return (
                            <option key={k} value={k}>
                              {idx === 0 ? `Mês Atual: ${formatExpenseMonthLabel(k)}` : `⏪ ${formatExpenseMonthLabel(k)}`}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-1.5">
                        Dia do Vencimento Mensal
                      </label>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-400">Todo dia</span>
                        <input
                          type="number"
                          min="1"
                          max="31"
                          value={dueDay}
                          onChange={(e) => setDueDay(Number(e.target.value))}
                          className="w-20 border-2 border-slate-100 rounded-2xl px-3 py-2.5 text-sm font-black text-center text-slate-900 focus:outline-none focus:border-slate-300 transition-all"
                          required
                        />
                        <span className="text-xs font-bold text-slate-400">de cada mês</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                        {expenseType === 'fixed' ? 'Data do Próximo Pagamento' : 'Data da Despesa'}
                      </label>
                      {date && date.slice(0, 7) < currentMonthKey && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black uppercase">
                          Retroativa
                        </span>
                      )}
                    </div>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full border-2 border-slate-100 rounded-2xl px-4 py-3 text-sm font-medium focus:outline-none focus:border-slate-300 transition-all"
                      required
                    />
                  </div>
                )}
              </div>

              {/* Card de Cotação e Conversão em Tempo Real (MZN -> BRL) */}
              {currency === 'MZN' && (
                <div className="p-4 bg-emerald-50/70 border border-emerald-200/90 rounded-2xl space-y-3 animate-in fade-in duration-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                      <div>
                        <p className="text-xs font-black text-emerald-950 flex items-center gap-1.5">
                          <span>{isCustomBrl ? 'Cotação Negociada Aplicada (MZN ↔ BRL)' : 'Cotação Oficial Metical (MZN) → Real (BRL)'}</span>
                          <span className="text-[10px] bg-emerald-200/80 text-emerald-800 px-1.5 py-0.2 rounded font-black">
                            {isCustomBrl ? 'Valor Já Convertido' : rateInfo?.source === 'api' ? 'Tempo Real' : rateInfo?.source === 'cache' ? 'Em Cache' : 'Estimada'}
                          </span>
                        </p>
                        <p className="text-[11px] text-emerald-700 font-bold">
                          1 MZN = R$ {exchangeRate.toFixed(4)} &bull; 1 BRL = {(1 / (exchangeRate || 1)).toFixed(2)} MT
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRefreshRate}
                        disabled={isLoadingRate}
                        className="px-2.5 py-1.5 rounded-xl bg-white border border-emerald-200 text-emerald-800 text-[11px] font-bold hover:bg-emerald-100/50 shadow-xs flex items-center gap-1 transition-all cursor-pointer"
                        title="Buscar cotação mais recente na internet"
                      >
                        <RefreshCw size={12} className={isLoadingRate ? "animate-spin" : ""} />
                        <span>{isLoadingRate ? 'Consultando...' : isCustomBrl ? 'Usar Cotação Oficial' : 'Atualizar Cotação'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsEditingRate(!isEditingRate)}
                        className="px-2.5 py-1.5 rounded-xl bg-white border border-emerald-200 text-slate-600 text-[11px] font-bold hover:bg-slate-50 shadow-xs transition-all cursor-pointer"
                      >
                        {isEditingRate ? 'Fechar' : 'Editar Taxa'}
                      </button>
                    </div>
                  </div>

                  {/* Edição Manual da Taxa se necessário */}
                  {isEditingRate && (
                    <div className="pt-2 border-t border-emerald-200/60 flex items-center gap-3">
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] font-black uppercase text-emerald-900">
                          1 MZN = R$
                        </label>
                        <input
                          type="number"
                          step="0.0001"
                          min="0.0001"
                          value={customRateInput}
                          onChange={(e) => setCustomRateInput(e.target.value)}
                          className="w-24 px-2 py-1 bg-white border border-emerald-300 rounded-lg text-xs font-black text-emerald-950 focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleApplyCustomRate}
                        className="px-3 py-1 bg-emerald-700 text-white rounded-lg text-xs font-bold hover:bg-emerald-800 cursor-pointer"
                      >
                        Aplicar
                      </button>
                    </div>
                  )}

                  {/* Conversão em Destaque */}
                  {parseFloat(amount) > 0 && (
                    <div className="pt-3 border-t border-emerald-200/80 flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-900">
                        Total convertido para o caixa consolidado (BRL):
                      </span>
                      <div className="text-right">
                        <span className="text-base font-black text-emerald-950 bg-white px-3 py-1 rounded-xl border border-emerald-300 shadow-sm inline-block">
                          R$ {(parseFloat(amountBrl) || (parseFloat(amount) * exchangeRate)).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                        <span className="block text-[10px] text-emerald-600 font-bold mt-0.5">
                          Calculado de {parseFloat(amount).toLocaleString('pt-BR')} MT
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Projeto / Centro de Custo */}
            <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <FolderKanban size={14} className="text-rose-500" />
                Projeto / Centro de Custo (De qual caixa sai?)
              </label>
              <select
                value={selectedModule}
                onChange={(e) => setSelectedModule(e.target.value)}
                disabled={lockModule}
                className="w-full px-4 py-3 bg-white border-2 border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-slate-400 disabled:opacity-70"
              >
                <option value="global">🏛️ Caixa Geral (Despesa Administrativa da ONG)</option>
                <option value="nutrition">🍲 Projeto Casa Nutri</option>
                <option value="communication">📣 Setor de Comunicação</option>
                {projects
                  .filter(p => {
                    const n = (p.name || '').toLowerCase();
                    return !n.includes('nutri') && !n.includes('comunica');
                  })
                  .map(p => (
                    <option key={p.id} value={p.id}>
                      📁 Projeto: {p.name}
                    </option>
                  ))}
              </select>
            </div>

            {/* Categoria e Conta */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                    Categoria
                  </label>
                  <span className="text-[10px] text-slate-400 font-bold">
                    Busque ou crie nova
                  </span>
                </div>
                <CategorySelectWithCreate
                  value={categoryId}
                  onChange={setCategoryId}
                  categories={localCategories}
                  type="expense"
                  onCategoryCreated={handleCategoryCreated}
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                    Conta de Pagamento
                  </label>
                  {!isCreatingAccount ? (
                    <button
                      type="button"
                      onClick={() => setIsCreatingAccount(true)}
                      className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
                    >
                      <Plus size={12} />
                      + Nova Conta
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => { setIsCreatingAccount(false); setNewAccountName(''); }}
                      className="text-[10px] font-bold text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  )}
                </div>

                {isCreatingAccount ? (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Nome da nova conta..."
                      value={newAccountName}
                      onChange={(e) => setNewAccountName(e.target.value)}
                      className="flex-1 border-2 border-indigo-200 rounded-2xl px-3.5 py-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={handleCreateAccount}
                      className="px-3 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl text-xs font-bold shadow-sm transition-all active:scale-95 cursor-pointer shrink-0"
                    >
                      Criar
                    </button>
                  </div>
                ) : (
                  <select
                    value={account}
                    onChange={(e) => setAccount(e.target.value)}
                    className="w-full border-2 border-slate-100 rounded-2xl px-4 py-3 text-xs font-bold text-slate-700 focus:outline-none focus:border-slate-300 transition-all bg-white"
                  >
                    {localAccounts.map(acc => (
                      <option key={acc.id} value={acc.name}>
                        {acc.name} {acc.description ? `(${acc.description})` : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* Recorrência e Departamento */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-2">
                  Departamento / Centro de Custo
                </label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="Ex: Nutrição Infantil, Saúde..."
                  className="w-full border-2 border-slate-100 rounded-2xl px-4 py-3 text-xs font-medium focus:outline-none focus:border-slate-300 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-2">
                  Status de Pagamento
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                  className="w-full border-2 border-slate-100 rounded-2xl px-4 py-3 text-xs font-bold text-slate-700 focus:outline-none focus:border-slate-300 transition-all bg-white"
                >
                  <option value="completed">Efetivado / Pago</option>
                  <option value="pending">Pendente / A Pagar</option>
                </select>
              </div>
            </div>

            {/* Observações */}
            <div>
              <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-2">
                Observações / Justificativa (Opcional)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Insira notas sobre contrato, fornecedor ou justificativa deste gasto..."
                className="w-full border-2 border-slate-100 rounded-2xl px-4 py-2.5 text-xs font-medium focus:outline-none focus:border-slate-300 transition-all"
              />
            </div>

          </div>

          {/* Botões do Rodapé */}
          <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-3 border-2 border-slate-100 text-slate-500 font-bold text-xs rounded-xl hover:bg-slate-50 transition-all"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-3 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition-all shadow-lg shadow-slate-900/20 active:scale-95 disabled:opacity-50"
            >
              {isSubmitting ? 'Salvando...' : 'Confirmar Despesa'}
            </button>
          </div>

        </form>

      </div>
    </div>
  );
}
