import { supabase } from '../lib/supabase';
import { Transaction, TransactionCategory } from '../pages/admin/Finance';
import { ExpensePayload } from '../components/admin/finance/ExpenseModal';

const LOCAL_STORAGE_PREFIX = 'yah_finance_transactions_';

export const PROJECT_OWN_INCOME_TAG = '[ENTRADA_PROPRIA]';
export const INTERNAL_REPASSE_TAG = '[REPASSE_INTERNO]';

/**
 * Identifica se uma transação é um repasse interno (saída do Caixa Central -> entrada no Projeto).
 * Entradas de projetos marcadas com [ENTRADA_PROPRIA] NÃO são repasses internos.
 */
export function isInternalRepasseTransaction(t: {
  type?: string;
  module?: string | null;
  notes?: string | null;
  description?: string | null;
}): boolean {
  if (t.type !== 'income') return false;
  const mod = (t.module || '').trim().toLowerCase();
  if (!mod || mod === 'global') return false;
  const notes = (t.notes || '').toUpperCase();
  if (notes.includes(PROJECT_OWN_INCOME_TAG)) return false;
  return true;
}

/**
 * Identifica se uma transação é uma Entrada Própria de um projeto (receita direta do projeto,
 * sem sair do Caixa Central).
 */
export function isProjectOwnIncomeTransaction(t: {
  type?: string;
  module?: string | null;
  notes?: string | null;
}): boolean {
  if (t.type !== 'income') return false;
  const mod = (t.module || '').trim().toLowerCase();
  if (!mod || mod === 'global') return false;
  return (t.notes || '').toUpperCase().includes(PROJECT_OWN_INCOME_TAG);
}

/**
 * Retorna a chave do mês local no formato 'YYYY-MM'.
 */
export function getLocalMonthKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Diferença em meses entre duas chaves 'YYYY-MM'.
 */
export function getMonthDiff(fromMonthKey: string, toMonthKey: string): number {
  const [fy, fm] = fromMonthKey.split('-').map(Number);
  const [ty, tm] = toMonthKey.split('-').map(Number);
  if (!fy || !fm || !ty || !tm) return 0;
  return (ty - fy) * 12 + (tm - fm);
}

/**
 * Verifica se uma recorrência deve ser gerada no mês atual com base na última ocorrência.
 */
export function isRecurrenceDueInMonth(recurrence: string | undefined, fromMonthKey: string, toMonthKey: string): boolean {
  const diff = getMonthDiff(fromMonthKey, toMonthKey);
  if (diff <= 0) return false;
  switch (recurrence || 'monthly') {
    case 'none':
      return false;
    case 'bimonthly':
      return diff >= 2 && diff % 2 === 0;
    case 'quarterly':
      return diff >= 3 && diff % 3 === 0;
    case 'semiannual':
      return diff >= 6 && diff % 6 === 0;
    case 'yearly':
      return diff >= 12 && diff % 12 === 0;
    case 'monthly':
    default:
      return diff >= 1;
  }
}

/**
 * Calcula o custo fixo mensal sem multiplicar por N meses históricos.
 * - Quando `selectedMonth` é um mês específico ('YYYY-MM'), soma os fixos daquele mês.
 * - Quando `selectedMonth === 'all'`, deduplica por template (descrição + módulo + conta),
 *   usando o valor mais recente de cada custo fixo.
 */
export function calculateMonthlyFixedTotal(expenses: Transaction[], selectedMonth: string = 'all'): number {
  const fixedOnly = expenses.filter(t => t.type === 'expense' && t.expense_type === 'fixed');
  if (selectedMonth && selectedMonth !== 'all') {
    return fixedOnly
      .filter(t => (t.date || '').substring(0, 7) === selectedMonth)
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
  }
  const latestByTemplate = new Map<string, Transaction>();
  fixedOnly.forEach(t => {
    const key = `${(t.description || '').trim().toLowerCase()}:::${(t.module || 'global').trim().toLowerCase()}:::${(t.account || '').trim().toLowerCase()}`;
    const existing = latestByTemplate.get(key);
    if (!existing || (t.date || '') > (existing.date || '')) {
      latestByTemplate.set(key, t);
    }
  });
  return Array.from(latestByTemplate.values()).reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
}

/**
 * Monta uma data válida 'YYYY-MM-DD' respeitando o último dia real do mês (evita 2026-02-31).
 */
export function buildSafeMonthDate(monthKey: string, desiredDay: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return `${monthKey}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const safeDay = Math.max(1, Math.min(desiredDay || 1, lastDay));
  return `${y}-${String(m).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

/**
 * Lê as transações armazenadas localmente como backup ou offline.
 */
export function getLocalTransactions(moduleName: string = 'nutrition'): Transaction[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${moduleName}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.warn(`Erro ao ler transações locais de ${moduleName}:`, e);
    return [];
  }
}

/**
 * Salva as transações localmente como backup persistente.
 */
export function setLocalTransactions(moduleName: string = 'nutrition', transactions: Transaction[]) {
  try {
    localStorage.setItem(`${LOCAL_STORAGE_PREFIX}${moduleName}`, JSON.stringify(transactions));
  } catch (e) {
    console.warn(`Erro ao persistir transações locais de ${moduleName}:`, e);
  }
}

/**
 * Salva uma transação de despesa de maneira progressiva e resiliente.
 * Trata colunas ausentes (currency, notes, original_amount, exchange_rate, module),
 * restrições de foreign key de categorias recém-criadas e restrições de recorrência.
 */
export async function saveExpenseTransaction(
  newExpense: ExpensePayload,
  moduleName: string = 'nutrition'
): Promise<Transaction> {
  const formattedOriginal = newExpense.original_amount
    ? newExpense.original_amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })
    : newExpense.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 });

  // Garante que a descrição tenha o contexto de moeda se for MZN
  let finalDescription = newExpense.description;
  if (newExpense.currency === 'MZN' && !finalDescription.includes('MT')) {
    finalDescription = `${finalDescription} (${formattedOriginal} MT)`;
  }

  // Sanitiza category_id para null se for vazio
  const rawCategoryId = (newExpense.category_id && newExpense.category_id.trim() !== '') 
    ? newExpense.category_id.trim() 
    : null;

  // Garante data válida (formato YYYY-MM-DD)
  let validDate = newExpense.date;
  if (!validDate || !validDate.includes('-')) {
    validDate = new Date().toISOString().split('T')[0];
  }

  // Monta payload completo
  const fullPayload: any = {
    description: finalDescription,
    amount: Number(newExpense.amount),
    type: 'expense',
    category_id: rawCategoryId,
    date: validDate,
    status: newExpense.status || 'completed',
    account: newExpense.account || 'Conta Principal',
    expense_type: newExpense.expense_type || 'fixed',
    recurrence: newExpense.recurrence || 'none',
    module: moduleName,
    notes: newExpense.notes || null,
    currency: newExpense.currency || 'BRL',
    original_amount: newExpense.original_amount || newExpense.amount,
    exchange_rate: newExpense.exchange_rate || 1
  };

  let savedData: any = null;
  let lastError: any = null;

  // TENTATIVA 1: Inserção completa com todas as colunas
  try {
    const res1 = await supabase.from('finance_transactions').insert([fullPayload]).select();
    if (!res1.error && res1.data && res1.data[0]) {
      savedData = res1.data[0];
    } else if (res1.error) {
      lastError = res1.error;
    }
  } catch (err: any) {
    lastError = err;
  }

  // TENTATIVA 2: Se deu erro de coluna (notes, currency, original_amount, exchange_rate),
  // remove as colunas adicionais e tenta com as colunas base + module
  if (!savedData) {
    const payloadNoCurrencyNotes: any = {
      description: finalDescription,
      amount: Number(newExpense.amount),
      type: 'expense',
      category_id: rawCategoryId,
      date: validDate,
      status: newExpense.status || 'completed',
      account: newExpense.account || 'Conta Principal',
      expense_type: newExpense.expense_type || 'fixed',
      recurrence: newExpense.recurrence || 'none',
      module: moduleName
    };

    try {
      const res2 = await supabase.from('finance_transactions').insert([payloadNoCurrencyNotes]).select();
      if (!res2.error && res2.data && res2.data[0]) {
        savedData = res2.data[0];
      } else if (res2.error) {
        lastError = res2.error;
      }
    } catch (err: any) {
      lastError = err;
    }
  }

  // TENTATIVA 3: Se deu erro de coluna module, remove module
  if (!savedData && lastError && (lastError.message?.includes('module') || lastError.message?.includes('column'))) {
    const payloadNoModule: any = {
      description: finalDescription,
      amount: Number(newExpense.amount),
      type: 'expense',
      category_id: rawCategoryId,
      date: validDate,
      status: newExpense.status || 'completed',
      account: newExpense.account || 'Conta Principal',
      expense_type: newExpense.expense_type || 'fixed',
      recurrence: newExpense.recurrence || 'none'
    };

    try {
      const res3 = await supabase.from('finance_transactions').insert([payloadNoModule]).select();
      if (!res3.error && res3.data && res3.data[0]) {
        savedData = res3.data[0];
      } else if (res3.error) {
        lastError = res3.error;
      }
    } catch (err: any) {
      lastError = err;
    }
  }

  // TENTATIVA 4: Se deu erro de Foreign Key na category_id (ex: categoria recém-criada localmente)
  if (!savedData && lastError && (
    lastError.message?.includes('foreign key') || 
    lastError.message?.includes('violates foreign key constraint') ||
    lastError.code === '23503'
  )) {
    console.warn('Erro de Foreign Key na categoria. Tentando salvar com category_id nulo...');
    const payloadNoCat: any = {
      description: finalDescription,
      amount: Number(newExpense.amount),
      type: 'expense',
      category_id: null,
      date: validDate,
      status: newExpense.status || 'completed',
      account: newExpense.account || 'Conta Principal',
      expense_type: newExpense.expense_type || 'fixed',
      recurrence: newExpense.recurrence || 'none',
      module: moduleName
    };

    try {
      const res4 = await supabase.from('finance_transactions').insert([payloadNoCat]).select();
      if (!res4.error && res4.data && res4.data[0]) {
        savedData = res4.data[0];
      } else if (res4.error && res4.error.message?.includes('column')) {
        // Tenta sem module também
        delete payloadNoCat.module;
        const res4b = await supabase.from('finance_transactions').insert([payloadNoCat]).select();
        if (!res4b.error && res4b.data && res4b.data[0]) {
          savedData = res4b.data[0];
        }
      }
    } catch (err: any) {
      lastError = err;
    }
  }

  // TENTATIVA 5: Se deu erro de Check Constraint na recorrência (ex: semiannual em banco antigo)
  if (!savedData && lastError && (
    lastError.message?.includes('check constraint') || 
    lastError.code === '23514'
  )) {
    console.warn('Erro de restrição de recorrência. Ajustando para "monthly"...');
    const payloadSafeRecurrence: any = {
      description: `${finalDescription} [${newExpense.recurrence}]`,
      amount: Number(newExpense.amount),
      type: 'expense',
      category_id: null,
      date: validDate,
      status: newExpense.status || 'completed',
      account: newExpense.account || 'Conta Principal',
      expense_type: newExpense.expense_type || 'fixed',
      recurrence: 'monthly',
      module: moduleName
    };

    try {
      const res5 = await supabase.from('finance_transactions').insert([payloadSafeRecurrence]).select();
      if (!res5.error && res5.data && res5.data[0]) {
        savedData = res5.data[0];
      }
    } catch (err: any) {
      lastError = err;
    }
  }

  // Monta objeto de retorno final garantindo tipagem
  let resultTx: Transaction;

  if (savedData) {
    resultTx = {
      ...(savedData as Transaction),
      currency: newExpense.currency || 'BRL',
      original_amount: newExpense.original_amount || newExpense.amount,
      exchange_rate: newExpense.exchange_rate || 1,
      module: moduleName,
      notes: newExpense.notes
    };
  } else {
    // Se tudo no Supabase falhou (ex: sem conexão, credenciais locais ou tabela inacessível)
    console.warn('Falha persistente no Supabase, gerando ID local seguro:', lastError);
    resultTx = {
      id: 'local_tx_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
      description: finalDescription,
      amount: Number(newExpense.amount),
      type: 'expense',
      category_id: rawCategoryId || undefined,
      date: validDate,
      status: newExpense.status || 'completed',
      account: newExpense.account || 'Conta Principal',
      expense_type: newExpense.expense_type || 'fixed',
      recurrence: newExpense.recurrence || 'none',
      module: moduleName,
      notes: newExpense.notes,
      currency: newExpense.currency || 'BRL',
      original_amount: newExpense.original_amount || newExpense.amount,
      exchange_rate: newExpense.exchange_rate || 1
    };
  }

  // Salva no cache persistente local para NUNCA perder os dados adicionados
  const existingLocal = getLocalTransactions(moduleName);
  const updatedLocal = [resultTx, ...existingLocal.filter(t => t.id !== resultTx.id)];
  setLocalTransactions(moduleName, updatedLocal);

  return resultTx;
}

/**
 * Garante que as transações recorrentes (custos fixos operacionais como aluguel, folha,
 * serviços e também apadrinhamentos/mantenedores mensais) tenham seus lançamentos gerados
 * para o mês atual, permitindo que a gestão financeira "comece novamente" na virada de cada mês.
 *
 * - Custos fixos entram como 'pending' (a pagar / a vencer) no novo mês.
 * - Receitas recorrentes de padrinhos/mantenedores entram para compor a realização e receita do mês.
 */
export async function ensureCurrentMonthRecurringTransactions(
  transactions: Transaction[],
  targetModule?: string
): Promise<Transaction[]> {
  if (!transactions || transactions.length === 0) return transactions;

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1; // 1-12
  const currentMonthKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;
  const currentDay = now.getDate();

  // 1. Filtra gastos fixos recorrentes
  const recurringFixed = transactions.filter(t => {
    if (t.type !== 'expense') return false;
    if (t.expense_type !== 'fixed') return false;
    if (targetModule && t.module && t.module !== 'global' && t.module !== targetModule) return false;
    const rec = t.recurrence || 'monthly';
    return rec !== 'none';
  });

  // 2. Filtra entradas recorrentes (mantenedores e padrinhos mensais) — NUNCA repasses e NUNCA pagamentos PIX/pacotes de meses específicos
  const recurringIncome = transactions.filter(t => {
    if (t.type !== 'income') return false;
    if (isInternalRepasseTransaction(t)) return false;
    if (t.recurrence === 'none') return false;

    const desc = (t.description || '').toLowerCase();
    const acc = (t.account || '').toLowerCase();
    const notesUpper = (t.notes || '').toUpperCase();

    if (desc.includes('repasse') || notesUpper.includes(INTERNAL_REPASSE_TAG)) return false;

    // Pagamentos via PIX ou pacotes de N meses (ex: "Pacote 3 Meses", "6 meses") são pagos antecipadamente e não devem gerar recorrência mensal automática
    const isPixOrFixedPackage =
      acc.includes('pix') ||
      desc.includes('pix') ||
      desc.includes('pacote') ||
      notesUpper.includes('PIX') ||
      /\b\d+\s*mes(es)?\b/i.test(desc);
    if (isPixOrFixedPackage) return false;

    const isRecurring = t.recurrence === 'monthly' ||
      desc.includes('mensal') ||
      desc.includes('recorr') ||
      t.category_id === 'cat_sponsorship' ||
      t.category_id === 'cat_monthly_maintainer';
    if (!isRecurring) return false;
    if (targetModule && t.module && t.module !== 'global' && t.module !== targetModule) return false;
    return true;
  });

  const missingTransactions: Transaction[] = [];

  // --- Processa Custos Fixos Recorrentes (aluguel, folha, contas, etc.) ---
  if (recurringFixed.length > 0) {
    const fixedTemplateMap = new Map<string, Transaction>();
    recurringFixed.forEach(t => {
      const desc = (t.description || '').trim().toLowerCase();
      const mod = (t.module || 'global').trim().toLowerCase();
      const acc = (t.account || '').trim().toLowerCase();
      const key = `${desc}:::${mod}:::${acc}`;

      const existing = fixedTemplateMap.get(key);
      if (!existing || (t.date || '') > (existing.date || '')) {
        fixedTemplateMap.set(key, t);
      }
    });

    for (const [key, template] of fixedTemplateMap.entries()) {
      const alreadyExistsInCurrentMonth = transactions.some(t => {
        if (t.type !== 'expense') return false;
        const tMonth = t.date ? t.date.substring(0, 7) : '';
        if (tMonth !== currentMonthKey) return false;
        
        const desc = (t.description || '').trim().toLowerCase();
        const mod = (t.module || 'global').trim().toLowerCase();
        const acc = (t.account || '').trim().toLowerCase();
        return `${desc}:::${mod}:::${acc}` === key;
      });

      if (!alreadyExistsInCurrentMonth) {
        const templateMonth = template.date ? template.date.substring(0, 7) : '';
        if (templateMonth && isRecurrenceDueInMonth(template.recurrence || 'monthly', templateMonth, currentMonthKey)) {
          let dueDay = template.due_day || 10;
          if (!template.due_day && template.date) {
            const parts = template.date.split('-');
            if (parts.length === 3) {
              const parsedDay = parseInt(parts[2], 10);
              if (!isNaN(parsedDay) && parsedDay >= 1 && parsedDay <= 31) {
                dueDay = parsedDay;
              }
            }
          }
          const newDate = buildSafeMonthDate(currentMonthKey, dueDay);

          const basePayload: any = {
            description: template.description,
            amount: Number(template.amount),
            type: 'expense',
            category_id: template.category_id || null,
            date: newDate,
            status: 'pending', // Começa como pendente/a pagar no novo mês!
            account: template.account || 'Conta Principal',
            expense_type: 'fixed',
            recurrence: template.recurrence || 'monthly',
            due_day: dueDay,
            module: template.module || 'global'
          };

          const fullPayload: any = {
            ...basePayload,
            currency: template.currency || 'BRL',
            original_amount: template.original_amount ?? template.amount,
            exchange_rate: template.exchange_rate ?? 1,
            notes: template.notes ? `[Renovação automática para ${currentMonthKey}] ${template.notes}` : `Renovação automática para ${currentMonthKey}`
          };

          let createdTx: Transaction | null = null;
          try {
            let { data, error } = await supabase.from('finance_transactions').insert([fullPayload]).select();
            if (error && error.message?.includes('column')) {
              const retry = await supabase.from('finance_transactions').insert([basePayload]).select();
              data = retry.data;
            }
            if (data && data[0]) {
              createdTx = data[0] as Transaction;
            }
          } catch (dbErr) {
            console.warn('Erro ao inserir renovação de custo fixo no Supabase:', dbErr);
          }

          if (!createdTx) {
            createdTx = {
              id: `local_recurring_exp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
              ...fullPayload
            };
          }

          missingTransactions.push(createdTx);
        }
      }
    }
  }

  // --- Processa Entradas Recorrentes (Doações Mensais / Padrinhos e Mantenedores) ---
  if (recurringIncome.length > 0) {
    const incomeTemplateMap = new Map<string, Transaction>();
    recurringIncome.forEach(t => {
      const desc = (t.description || '').trim().toLowerCase();
      const mod = (t.module || 'global').trim().toLowerCase();
      const key = `${desc}:::${mod}`;

      const existing = incomeTemplateMap.get(key);
      if (!existing || (t.date || '') > (existing.date || '')) {
        incomeTemplateMap.set(key, t);
      }
    });

    for (const [key, template] of incomeTemplateMap.entries()) {
      const alreadyExistsInCurrentMonth = transactions.some(t => {
        if (t.type !== 'income') return false;
        const tMonth = t.date ? t.date.substring(0, 7) : '';
        if (tMonth !== currentMonthKey) return false;
        
        const desc = (t.description || '').trim().toLowerCase();
        const mod = (t.module || 'global').trim().toLowerCase();
        return `${desc}:::${mod}` === key;
      });

      if (!alreadyExistsInCurrentMonth) {
        const templateMonth = template.date ? template.date.substring(0, 7) : '';
        if (templateMonth && templateMonth < currentMonthKey) {
          let recDay = 20;
          if (template.date) {
            const parts = template.date.split('-');
            if (parts.length === 3) {
              const parsedDay = parseInt(parts[2], 10);
              if (!isNaN(parsedDay) && parsedDay >= 1 && parsedDay <= 31) {
                recDay = Math.min(parsedDay, 28);
              }
            }
          }
          const newDate = buildSafeMonthDate(currentMonthKey, recDay);

          const isSp = template.category_id === 'cat_sponsorship' ||
            (template.description || '').toLowerCase().includes('apadrinh') ||
            (template.description || '').toLowerCase().includes('padrinho');
          // REGRA DE OURO: Apadrinhamento de criança tem valor nominal mínimo de R$ 90,00 por cota (corrige apenas mocks legados <= 35, preservando valores líquidos descontados de taxa Stripe ex: R$ 86,02)
          const rawTemplateAmt = Number(template.amount) || 0;
          const finalAmt = isSp ? (rawTemplateAmt > 0 && rawTemplateAmt <= 35 ? 90 : (rawTemplateAmt || 90)) : rawTemplateAmt;

          const basePayload: any = {
            description: template.description,
            amount: finalAmt,
            type: 'income',
            category_id: template.category_id || 'cat_sponsorship',
            date: newDate,
            status: 'pending', // Começa pendente até a confirmação real do pagamento
            account: template.account || 'Cartão de Crédito',
            module: template.module || 'global'
          };

          const existingStripeNetTag = (template.notes || '').match(/\[STRIPE_NET:[^\]]+\]/)?.[0] || '';
          const fullPayload: any = {
            ...basePayload,
            ...(template.original_amount !== undefined ? { original_amount: template.original_amount } : {}),
            recurrence: 'monthly',
            notes: [`[Recorrência mensal automática para ${currentMonthKey}]`, existingStripeNetTag].filter(Boolean).join(' ')
          };

          let createdTx: Transaction | null = null;
          try {
            let { data, error } = await supabase.from('finance_transactions').insert([fullPayload]).select();
            if (error && error.message?.includes('column')) {
              const retry = await supabase.from('finance_transactions').insert([basePayload]).select();
              data = retry.data;
            }
            if (data && data[0]) {
              createdTx = data[0] as Transaction;
            }
          } catch (dbErr) {
            console.warn('Erro ao inserir renovação de receita recorrente no Supabase:', dbErr);
          }

          if (!createdTx) {
            createdTx = {
              id: `local_recurring_inc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
              ...fullPayload
            };
          }

          missingTransactions.push(createdTx);
        }
      }
    }
  }

  if (missingTransactions.length === 0) {
    return transactions;
  }

  const combined = [...missingTransactions, ...transactions].sort((a, b) => {
    const timeA = new Date(a.date || '').getTime() || 0;
    const timeB = new Date(b.date || '').getTime() || 0;
    return timeB - timeA;
  });

  return combined;
}

/**
 * Alias de compatibilidade para garantir custos fixos
 */
export const ensureCurrentMonthRecurringExpenses = ensureCurrentMonthRecurringTransactions;

/**
 * Carrega as transações do módulo com mesclagem e sincronização segura entre Supabase e LocalStorage.
 */
export async function fetchModuleTransactions(moduleName: string = 'nutrition'): Promise<Transaction[]> {
  const localList = getLocalTransactions(moduleName);

  try {
    let txs: any[] = [];
    
    // Tenta carregar com filtro de module
    const { data: moduleData, error: moduleError } = await supabase
      .from('finance_transactions')
      .select('*')
      .eq('module', moduleName)
      .order('date', { ascending: false });

    if (!moduleError && moduleData) {
      txs = moduleData;

      // Garante que repasses internos identificados pela descrição (como na Central Financeira ADM)
      // também apareçam no módulo mesmo que `module` tenha sido salvo como 'global' ou vazio
      if (moduleName === 'nutrition' || moduleName === 'communication') {
        const keywords = moduleName === 'nutrition'
          ? ['casa nutri', 'nutrição', 'nutricao']
          : ['comunicação', 'comunicacao'];
        const orFilter = keywords.map(k => `description.ilike.%${k}%`).join(',');
        const { data: extraIncomes } = await supabase
          .from('finance_transactions')
          .select('*')
          .eq('type', 'income')
          .or(orFilter)
          .order('date', { ascending: false });

        if (extraIncomes && extraIncomes.length > 0) {
          const existingIds = new Set(txs.map(t => t.id));
          extraIncomes.forEach((item: any) => {
            if (!existingIds.has(item.id)) {
              txs.push(item);
              existingIds.add(item.id);
            }
          });
        }
      }
    } else {
      // Se deu erro (ex: coluna module não existe), tenta carregar tudo
      const { data: allData, error: allError } = await supabase
        .from('finance_transactions')
        .select('*')
        .order('date', { ascending: false });

      if (!allError && allData) {
        // Se a coluna module existir no resultado, filtra. Se não, traz tudo ou filtra por contexto
        txs = allData.filter((t: any) => !t.module || t.module === moduleName);
      }
    }

    // Mescla itens do Supabase com os locais
    const dbIds = new Set(txs.map(t => t.id));
    
    // Itens locais que ainda não estão no banco (ex: salvos offline ou com id local_)
    const pendingLocal = localList.filter(l => !dbIds.has(l.id) && l.id.startsWith('local_'));

    // Tenta sincronizar itens locais pendentes para o Supabase (para que ADM e Prestação de Contas enxerguem)
    const remainingLocal: Transaction[] = [];
    for (const localItem of pendingLocal) {
      const alreadyInDb = txs.some(
        t =>
          t.type === localItem.type &&
          (t.date || '').substring(0, 10) === (localItem.date || '').substring(0, 10) &&
          Math.abs(Number(t.amount || 0) - Number(localItem.amount || 0)) < 0.01 &&
          (t.description || '').trim().toLowerCase() === (localItem.description || '').trim().toLowerCase()
      );
      if (alreadyInDb) {
        continue;
      }

      const syncPayload: any = {
        description: localItem.description,
        amount: Number(localItem.amount) || 0,
        type: localItem.type,
        category_id: localItem.category_id || null,
        date: localItem.date,
        status: localItem.status || 'completed',
        account: localItem.account || 'Conta Principal',
        expense_type: localItem.expense_type || 'variable',
        recurrence: localItem.recurrence || 'none',
        module: localItem.module || moduleName,
        notes: localItem.notes || null,
        currency: localItem.currency || 'BRL',
        original_amount: localItem.original_amount ?? localItem.amount,
        exchange_rate: localItem.exchange_rate ?? 1
      };

      try {
        const { data: syncedRow, error: syncErr } = await supabase
          .from('finance_transactions')
          .insert([syncPayload])
          .select();
        if (!syncErr && syncedRow && syncedRow[0]) {
          txs.push(syncedRow[0]);
          dbIds.add(syncedRow[0].id);
        } else {
          remainingLocal.push(localItem);
        }
      } catch {
        remainingLocal.push(localItem);
      }
    }

    // Atualiza local storage com o que veio do banco + pendentes locais não sincronizados
    const merged = [
      ...remainingLocal,
      ...txs.map(t => {
        // Preserva metadados locais de moeda/notas se o banco não tiver
        const localMatch = localList.find(l => l.id === t.id);
        return {
          ...t,
          currency: (t.currency && String(t.currency).trim()) ? t.currency : (localMatch?.currency || 'BRL'),
          original_amount: (t.original_amount != null) ? t.original_amount : localMatch?.original_amount,
          exchange_rate: (t.exchange_rate != null) ? t.exchange_rate : localMatch?.exchange_rate,
          notes: t.notes || localMatch?.notes
        };
      })
    ];

    const finalTxs = await ensureCurrentMonthRecurringTransactions(merged, moduleName);
    setLocalTransactions(moduleName, finalTxs);
    return finalTxs;
  } catch (err) {
    console.warn(`Erro ao buscar transações de ${moduleName} do Supabase, usando cache local:`, err);
    return await ensureCurrentMonthRecurringTransactions(localList, moduleName);
  }
}

/**
 * Remove transação do Supabase e do LocalStorage.
 */
export async function deleteModuleTransaction(id: string, moduleName: string = 'nutrition') {
  try {
    if (!id.startsWith('local_')) {
      await supabase.from('finance_transactions').delete().eq('id', id);
    }
  } catch (e) {
    console.warn('Erro ao deletar no Supabase:', e);
  } finally {
    const localList = getLocalTransactions(moduleName);
    setLocalTransactions(moduleName, localList.filter(t => t.id !== id));
  }
}

/**
 * Alterna status da transação no Supabase e no LocalStorage.
 */
export async function toggleModuleTransactionStatus(
  id: string, 
  nextStatus: 'completed' | 'pending', 
  moduleName: string = 'nutrition'
) {
  try {
    if (!id.startsWith('local_')) {
      await supabase.from('finance_transactions').update({ status: nextStatus }).eq('id', id);
    }
  } catch (e) {
    console.warn('Erro ao atualizar status no Supabase:', e);
  } finally {
    const localList = getLocalTransactions(moduleName);
    setLocalTransactions(moduleName, localList.map(t => t.id === id ? { ...t, status: nextStatus } : t));
  }
}

/**
 * Atualiza dados de pagamento no Supabase e no LocalStorage.
 */
export async function updateModuleTransactionPayment(
  id: string,
  updates: {
    status?: 'completed' | 'pending';
    amount?: number;
    original_amount?: number | null;
    exchange_rate?: number | null;
    currency?: 'BRL' | 'MZN';
    date?: string;
    notes?: string;
    category_id?: string;
    description?: string;
    module?: string;
  },
  moduleName: string = 'nutrition'
) {
  try {
    if (!id.startsWith('local_')) {
      const payload: any = {
        ...(updates.status ? { status: updates.status } : {}),
        ...(updates.amount !== undefined ? { amount: updates.amount } : {}),
        ...(updates.currency ? { currency: updates.currency } : {}),
        ...(updates.date ? { date: updates.date } : {}),
        ...(updates.notes !== undefined ? { notes: updates.notes } : {}),
        ...(updates.category_id !== undefined ? { category_id: updates.category_id } : {}),
        ...(updates.description ? { description: updates.description } : {}),
        ...(updates.module !== undefined ? { module: updates.module } : {})
      };

      let { error } = await supabase.from('finance_transactions').update({
        ...payload,
        ...('original_amount' in updates ? { original_amount: updates.original_amount ?? null } : {}),
        ...('exchange_rate' in updates ? { exchange_rate: updates.exchange_rate ?? null } : {})
      }).eq('id', id);

      if (error && error.message?.includes('column')) {
        await supabase.from('finance_transactions').update(payload).eq('id', id);
      }
    }
  } catch (e) {
    console.warn('Erro ao atualizar pagamento no Supabase:', e);
  } finally {
    const localList = getLocalTransactions(moduleName);
    setLocalTransactions(moduleName, localList.map(t => t.id === id ? { ...t, ...updates } as Transaction : t));
  }
}
