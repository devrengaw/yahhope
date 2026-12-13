import React, { useEffect, useState, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ShieldCheck,
  TrendingUp,
  TrendingDown,
  Wallet,
  Building2,
  Heart,
  Repeat,
  DollarSign,
  CheckCircle2,
  Clock,
  Sparkles,
  ArrowUpRight,
  ExternalLink,
  Calendar,
  FileCheck2,
  Globe,
  QrCode,
  Layers,
  Target,
  Tag,
  Camera,
  X,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { SEO } from '../../components/common/SEO';
import { PublicFooter } from '../../components/PublicFooter';
import { cn } from '../../lib/utils';
import { useLanguage } from '../../contexts/LanguageContext';
import { LanguageSwitcher } from '../../components/common/LanguageSwitcher';
import { getTranslationCache, translateHtmlOrPlainText } from '../../i18n/autoTranslate';
import { isSpamFinanceTransaction, deduplicateFinanceTransactions } from '../../utils/userCleanup';
import {
  isInternalRepasseTransaction,
  isProjectOwnIncomeTransaction
} from '../../services/financeTransactionService';
import {
  fetchAndSyncCategories,
  getLocalCategories,
  TransactionCategory
} from '../../services/financeCategoryService';
import {
  getGatewayFeeConfig,
  resolveTransactionGatewayAmounts
} from '../../services/gatewayFeeService';
import {
  ACCOUNTABILITY_2026_DOMAIN,
  ACCOUNTABILITY_2026_URL,
  AccountabilityConfig,
  DEFAULT_ACCOUNTABILITY_CONFIG,
  fetchAccountabilityConfig,
  getLocalAccountabilityConfig
} from '../../services/accountabilityService';

interface PublicTx {
  id: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
  category_id?: string;
  date: string;
  status: 'pending' | 'completed';
  account: string;
  module?: string;
  original_amount?: number;
  recurrence?: string;
  notes?: string;
  currency?: string;
}

interface PublicProject {
  id: string;
  name: string;
  description?: string;
  status?: string;
  budget?: number;
  category?: string;
  module?: string;
}

export function Accountability2026() {
  const { tr, isEn } = useLanguage();
  const [searchParams] = useSearchParams();
  const forceLivePreview = searchParams.get('preview') === 'live';

  const [config, setConfig] = useState<AccountabilityConfig>(() => getLocalAccountabilityConfig());
  const [transactions, setTransactions] = useState<PublicTx[]>([]);
  const [projects, setProjects] = useState<PublicProject[]>([]);
  const [categories, setCategories] = useState<TransactionCategory[]>(() => getLocalCategories());
  const [loading, setLoading] = useState(true);
  const [selectedYear, setSelectedYear] = useState<'2026' | 'all'>('2026');
  const [translationRevision, setTranslationRevision] = useState(0);
  const [selectedPhoto, setSelectedPhoto] = useState<{ src: string; alt: string } | null>(null);
  const [carouselIdx, setCarouselIdx] = useState(0);

  const galleryPhotos = [
    {
      src: '/images/prestacao2026/nutri-1.jpg',
      eyebrow: tr('CASA NUTRI • MOÇAMBIQUE', 'CASA NUTRI • MOZAMBIQUE'),
      title: tr('Atendimento nutricional', 'Nutritional care'),
      alt: tr('Atendimento nutricional na Casa Nutri — Moçambique', 'Nutritional care at Casa Nutri — Mozambique')
    },
    {
      src: '/images/prestacao2026/nutri-2.jpg',
      eyebrow: tr('CUIDADO CONTÍNUO', 'ONGOING CARE'),
      title: tr('Acompanhamento de mães e filhos', 'Care for mothers and children'),
      alt: tr('Criança e mãe acompanhadas pela equipe YAH Hope', 'Child and mother cared for by the YAH Hope team')
    },
    {
      src: '/images/prestacao2026/nutri-3.jpg',
      eyebrow: tr('SAÚDE INFANTIL', 'CHILD HEALTH'),
      title: tr('Avaliação clínica em campo', 'Clinical checkup in the field'),
      alt: tr('Avaliação clínica e acompanhamento infantil', 'Clinical evaluation and child monitoring')
    },
    {
      src: '/images/prestacao2026/nutri-4.jpg',
      eyebrow: tr('PRESENÇA DIÁRIA', 'DAILY PRESENCE'),
      title: tr('Acolhimento às famílias', 'Supporting local families'),
      alt: tr('Acolhimento e cuidado diário às famílias', 'Daily care and support for families')
    },
    {
      src: '/images/prestacao2026/nutri-5.jpg',
      eyebrow: tr('MONITORAMENTO', 'MONITORING'),
      title: tr('Medição nutricional (MUAC)', 'Nutritional MUAC screening'),
      alt: tr('Medição nutricional (MUAC) na Casa Nutri', 'Nutritional MUAC measurement at Casa Nutri')
    },
    {
      src: '/images/prestacao2026/nutri-6.jpg',
      eyebrow: tr('SUPLEMENTAÇÃO', 'SUPPLEMENTATION'),
      title: tr('Entrega de multivitamínicos', 'Multivitamin distribution'),
      alt: tr('Entrega de multivitamínicos e suplementação infantil', 'Delivery of multivitamins and child supplementation')
    },
    {
      src: '/images/prestacao2026/nutri-7.jpg',
      eyebrow: tr('ESPERANÇA REAL', 'REAL HOPE'),
      title: tr('Vidas transformadas', 'Transformed lives'),
      alt: tr('Família atendida pelo programa de nutrição infantil', 'Family cared for by the child nutrition program')
    }
  ];

  useEffect(() => {
    if (selectedPhoto) return;
    const timer = setInterval(() => {
      setCarouselIdx((prev) => (prev + 1) % galleryPhotos.length);
    }, 5500);
    return () => clearInterval(timer);
  }, [selectedPhoto, galleryPhotos.length]);

  useEffect(() => {
    if (!isEn) return;

    const cache = getTranslationCache();
    const toTranslate = new Set<string>();

    const queueIfNeeded = (val?: string) => {
      const trimmed = val?.trim();
      if (trimmed && !cache[trimmed]) {
        toTranslate.add(trimmed);
      }
    };

    if (config.title !== DEFAULT_ACCOUNTABILITY_CONFIG.title) {
      queueIfNeeded(config.title);
    }
    if (config.subtitle !== DEFAULT_ACCOUNTABILITY_CONFIG.subtitle) {
      queueIfNeeded(config.subtitle);
    }
    if (config.thankYouMessage !== DEFAULT_ACCOUNTABILITY_CONFIG.thankYouMessage) {
      queueIfNeeded(config.thankYouMessage);
    }

    for (const p of projects) {
      queueIfNeeded(p.name);
      queueIfNeeded(p.description);
      queueIfNeeded(p.category);
    }

    for (const c of categories) {
      if (c.type === 'expense') {
        queueIfNeeded(c.name);
      }
    }

    if (toTranslate.size === 0) return;

    let cancelled = false;
    Promise.all(Array.from(toTranslate).map((text) => translateHtmlOrPlainText(text))).then(() => {
      if (!cancelled) {
        setTranslationRevision((r) => r + 1);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isEn, config, projects]);

  useEffect(() => {
    let mounted = true;
    const loadAll = async () => {
      setLoading(true);
      try {
        const [cfg, txRes, projRes, syncedCats] = await Promise.all([
          fetchAccountabilityConfig(),
          supabase.from('finance_transactions').select('*').order('date', { ascending: false }),
          supabase.from('projects').select('*').order('created_at', { ascending: false }),
          fetchAndSyncCategories()
        ]);

        if (!mounted) return;
        setConfig(cfg);
        if (syncedCats && syncedCats.length > 0) {
          setCategories(syncedCats);
        }

        if (txRes.data) {
          const activeFeeCfg = getGatewayFeeConfig();
          const nonSpam = txRes.data
            .filter((t: any) => !isSpamFinanceTransaction(t))
            .map((t: any) => {
              const desc = (t.description || '').toLowerCase();
              const isPadrinhoTx =
                t.type === 'income' &&
                (t.category_id === 'cat_sponsorship' || desc.includes('apadrinh') || desc.includes('padrinho'));
              if (isPadrinhoTx && t.amount > 0 && t.amount <= 35 && (!t.original_amount || t.original_amount <= 35)) {
                return { ...t, amount: 90 };
              }
              return t;
            });
          const { cleanList } = deduplicateFinanceTransactions(nonSpam);
          const netNormalizedTxs = cleanList.map((t: any) => {
            if (t.type !== 'income' || isInternalRepasseTransaction(t)) return t;
            const gw = resolveTransactionGatewayAmounts(t, activeFeeCfg);
            if (!gw.isGatewayTx || gw.feeAmount <= 0) return t;
            const effectiveAmt = activeFeeCfg.useNetAmountInFinance ? gw.netAmount : gw.grossAmount;
            return {
              ...t,
              amount: effectiveAmt,
              original_amount: gw.grossAmount
            };
          });
          setTransactions(netNormalizedTxs as PublicTx[]);
        }

        if (projRes.data) {
          setProjects(projRes.data as PublicProject[]);
        }
      } catch (err) {
        console.error('Erro ao carregar dados de prestação de contas:', err);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadAll();
    return () => {
      mounted = false;
    };
  }, []);

  const isInternalRepasse = (t: PublicTx): boolean => isInternalRepasseTransaction(t);

  const classifyOrigin = (t: PublicTx): 'padrinhos' | 'mantenedores' | 'doacoes' => {
    const desc = (t.description || '').toLowerCase();
    const gross = Number(t.original_amount || t.amount || 0);
    if (
      desc.includes('mantenedor') ||
      desc.includes('apoio geral') ||
      desc.includes('fundo casa nutri') ||
      t.category_id === 'cat_monthly_maintainer' ||
      (desc.includes('recorrência mensal') && gross < 80)
    ) {
      return 'mantenedores';
    }
    if (
      desc.includes('apadrinh') ||
      desc.includes('padrinho') ||
      desc.includes('cota') ||
      t.category_id === 'cat_sponsorship'
    ) {
      return 'padrinhos';
    }
    if (desc.includes('recorrência') || desc.includes('recorrencia') || t.recurrence === 'monthly') {
      return 'mantenedores';
    }
    return 'doacoes';
  };

  const summary = useMemo(() => {
    const matchesPeriod = (dateStr?: string) => {
      if (selectedYear === 'all') return true;
      return (dateStr || '').startsWith('2026');
    };

    const matchesUpToPeriod = (dateStr?: string) => {
      if (selectedYear === 'all') return true;
      const yearPrefix = (dateStr || '').slice(0, 4);
      return !yearPrefix || yearPrefix <= '2026';
    };

    const resolveExpenseModule = (t: PublicTx): string => {
      const m = (t.module || '').trim().toLowerCase();
      if (m && m !== 'global') return m;
      const acc = (t.account || '').trim().toLowerCase();
      if (acc === 'conta projetos' || acc.includes('nutri')) return 'nutrition';
      if (acc === 'conta comunicação' || acc === 'conta comunicacao') return 'communication';
      return 'global';
    };

    const periodTxs = transactions.filter(t => matchesPeriod(t.date));
    const externalIncomes = periodTxs.filter(t => t.type === 'income' && !isInternalRepasse(t) && t.status === 'completed');
    const repasses = periodTxs.filter(t => isInternalRepasse(t));
    const completedExpenses = periodTxs.filter(t => t.type === 'expense' && t.status === 'completed');

    const totalIncome = externalIncomes.reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const padrinhosIncome = externalIncomes
      .filter(t => classifyOrigin(t) === 'padrinhos')
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const mantenedoresIncome = externalIncomes
      .filter(t => classifyOrigin(t) === 'mantenedores')
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const doacoesIncome = externalIncomes
      .filter(t => classifyOrigin(t) === 'doacoes')
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);

    const totalExpense = completedExpenses.reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const totalRepassed = repasses.reduce((acc, t) => acc + Number(t.amount || 0), 0);

    // Posição de caixa acumulada até o período (mesma regra da Central Financeira)
    const cumTxs = transactions.filter(t => matchesUpToPeriod(t.date));
    const cumExternalIncomes = cumTxs.filter(t => t.type === 'income' && !isInternalRepasse(t) && t.status === 'completed');
    const cumCentralIncomes = cumExternalIncomes
      .filter(t => !isProjectOwnIncomeTransaction(t))
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const cumProjectOwnIncomes = cumExternalIncomes
      .filter(t => isProjectOwnIncomeTransaction(t))
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const cumRepassedList = cumTxs.filter(t => isInternalRepasse(t));
    const cumRepassed = cumRepassedList.reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const cumCompletedExpenses = cumTxs.filter(t => t.type === 'expense' && t.status === 'completed');
    const cumGlobalExpenses = cumCompletedExpenses
      .filter(t => resolveExpenseModule(t) === 'global')
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);
    const cumProjectExpenses = cumCompletedExpenses
      .filter(t => resolveExpenseModule(t) !== 'global')
      .reduce((acc, t) => acc + Number(t.amount || 0), 0);

    const centralCash = cumCentralIncomes - cumGlobalExpenses - cumRepassed;
    const projectsCash = cumRepassed + cumProjectOwnIncomes - cumProjectExpenses;
    const consolidatedCash = centralCash + projectsCash;

    // Projetos executados
    const cache = isEn ? getTranslationCache() : {};
    const translateDynamic = (text?: string): string | undefined => {
      if (!text) return text;
      if (!isEn) return text;
      return cache[text.trim()] || text;
    };

    const nutriProj = projects.find(p => (p.name || '').toLowerCase().includes('nutri'));
    const commProj = projects.find(p => (p.name || '').toLowerCase().includes('comunica') || p.module === 'communication');

    const buildProjectSummary = (
      moduleKey: string,
      matchName: string,
      displayName: string,
      description: string,
      category: string
    ) => {
      const nameLower = matchName.toLowerCase();
      const modKeyLower = moduleKey.toLowerCase();
      const projRepasses = repasses.filter(r => {
        const m = (r.module || '').toLowerCase();
        const d = (r.description || '').toLowerCase();
        return m === modKeyLower || d.includes(nameLower);
      });
      const projOwnIncomes = externalIncomes.filter(
        t => isProjectOwnIncomeTransaction(t) && (t.module || '').toLowerCase() === modKeyLower
      );
      const projExpenses = completedExpenses.filter(e => {
        const m = resolveExpenseModule(e);
        const d = (e.description || '').toLowerCase();
        return m === modKeyLower || (moduleKey !== 'nutrition' && moduleKey !== 'communication' && d.includes(nameLower));
      });

      const repassedAmt =
        projRepasses.reduce((a, r) => a + Number(r.amount || 0), 0) +
        projOwnIncomes.reduce((a, t) => a + Number(t.amount || 0), 0);
      const spentAmt = projExpenses.reduce((a, e) => a + Number(e.amount || 0), 0);
      const cashBalance = repassedAmt - spentAmt;

      return {
        id: moduleKey,
        name: displayName,
        description,
        category,
        repassedAmt,
        spentAmt,
        cashBalance,
        investedAmt: Math.max(repassedAmt, spentAmt),
        status: isEn ? 'In progress' : 'Em execução'
      };
    };

    const defaultNutriName = tr('Casa Nutri — Nutrição Infantil (Moçambique)', 'Casa Nutri — Child Nutrition (Mozambique)');
    const defaultNutriDesc = tr(
      'Acompanhamento nutricional clínico, suplementação, cestas básicas, visitas domiciliares e cuidado contínuo às crianças e famílias em Moçambique.',
      'Clinical nutritional monitoring, supplementation, food baskets, home visits, and ongoing care for children and families in Mozambique.'
    );
    const defaultCommName = tr('Comunicação, Transparência & Captação', 'Communication, Transparency & Fundraising');
    const defaultCommDesc = tr(
      'Manutenção da plataforma de apadrinhamento, portal do mantenedor, prestação de contas e mobilização de novos apoiadores.',
      'Maintenance of the sponsorship platform, supporter portal, financial reporting, and mobilization of new supporters.'
    );

    const executedProjects = [
      buildProjectSummary(
        'nutrition',
        nutriProj?.name || defaultNutriName,
        translateDynamic(nutriProj?.name) || defaultNutriName,
        translateDynamic(nutriProj?.description) || defaultNutriDesc,
        tr('Saúde & Nutrição Infantil', 'Child Health & Nutrition')
      ),
      buildProjectSummary(
        'communication',
        commProj?.name || defaultCommName,
        translateDynamic(commProj?.name) || defaultCommName,
        translateDynamic(commProj?.description) || defaultCommDesc,
        tr('Infraestrutura & Transparência', 'Infrastructure & Transparency')
      ),
      ...projects
        .filter(p => {
          const n = (p.name || '').toLowerCase();
          return !n.includes('nutri') && !n.includes('comunica') && p.module !== 'communication';
        })
        .map(p =>
          buildProjectSummary(
            p.id,
            p.name,
            translateDynamic(p.name) || p.name,
            translateDynamic(p.description) || tr('Projeto social acompanhado e executado pela YAH Hope.', 'Social project monitored and executed by YAH Hope.'),
            translateDynamic(p.category) || tr('Desenvolvimento Social', 'Social Development')
          )
        )
    ];

    // Gastos agrupados por categoria
    const categoryTotalsMap = new Map<string, { id: string; name: string; amount: number; count: number }>();
    completedExpenses.forEach(exp => {
      const catId = exp.category_id || 'sem_categoria';
      const foundCat = categories.find(c => c.id === catId);
      const rawName = foundCat?.name || tr('Outras Despesas Operacionais', 'Other Operating Expenses');
      const displayName = foundCat ? (translateDynamic(rawName) || rawName) : rawName;
      const existing = categoryTotalsMap.get(catId);
      if (existing) {
        existing.amount += Number(exp.amount || 0);
        existing.count += 1;
      } else {
        categoryTotalsMap.set(catId, {
          id: catId,
          name: displayName,
          amount: Number(exp.amount || 0),
          count: 1
        });
      }
    });

    const categoryExpenses = Array.from(categoryTotalsMap.values())
      .sort((a, b) => b.amount - a.amount)
      .map(cat => ({
        ...cat,
        percentage: totalExpense > 0 ? Math.round((cat.amount / totalExpense) * 100) : 0
      }));

    return {
      totalIncome,
      padrinhosIncome,
      mantenedoresIncome,
      doacoesIncome,
      totalExpense,
      totalRepassed,
      centralCash,
      projectsCash,
      consolidatedCash,
      executedProjects,
      categoryExpenses
    };
  }, [transactions, projects, categories, selectedYear, isEn, tr, translationRevision]);

  const showNumbers = config.mode === 'published' || config.showLiveNumbers || forceLivePreview;
  const cache = isEn ? getTranslationCache() : {};
  const displayTitle = isEn
    ? config.title === DEFAULT_ACCOUNTABILITY_CONFIG.title
      ? config.titleEn || DEFAULT_ACCOUNTABILITY_CONFIG.titleEn || config.title
      : cache[config.title.trim()] || config.title
    : config.title;
  const displaySubtitle = isEn
    ? config.subtitle === DEFAULT_ACCOUNTABILITY_CONFIG.subtitle
      ? config.subtitleEn || DEFAULT_ACCOUNTABILITY_CONFIG.subtitleEn || config.subtitle
      : cache[config.subtitle.trim()] || config.subtitle
    : config.subtitle;
  const displayThankYouMessage = isEn
    ? config.thankYouMessage === DEFAULT_ACCOUNTABILITY_CONFIG.thankYouMessage
      ? config.thankYouMessageEn || DEFAULT_ACCOUNTABILITY_CONFIG.thankYouMessageEn || config.thankYouMessage
      : cache[config.thankYouMessage.trim()] || config.thankYouMessage
    : config.thankYouMessage;

  return (
    <div className="min-h-screen bg-white flex flex-col font-gotham-regular text-slate-800 antialiased selection:bg-[#F49853] selection:text-white">
      <SEO
        title={tr('Prestação de Contas 2026 | YAH Hope', '2026 Accountability Report | YAH Hope')}
        description={tr(
          'Portal Oficial de Transparência e Prestação de Contas 2026 da YAH Hope: Entradas, Saídas, Saldo em Caixa e Projetos Executados.',
          'Official 2026 Transparency and Accountability Portal of YAH Hope: Income, Expenses, Cash Balance, and Executed Projects.'
        )}
      />

      {/* TOP BAR INSTITUCIONAL (Padrão Página Inicial) */}
      <header className="bg-white/95 border-b border-orange-100/80 sticky top-0 z-40 backdrop-blur-md shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-18 flex items-center justify-between gap-4">
          <a href="https://yahhope.com" className="flex items-center gap-3 group">
            <img
              src="/logo_header.png"
              alt="YAH Hope"
              className="h-9 sm:h-10 w-auto object-contain"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <div>
              <span className="font-heading font-black text-base tracking-tight text-slate-900 block leading-none">
                YAH HOPE
              </span>
              <span className="text-[10px] text-[#F49853] font-gotham-bold uppercase tracking-widest block mt-0.5">
                {ACCOUNTABILITY_2026_DOMAIN}
              </span>
            </div>
          </a>

          <div className="flex items-center gap-2.5">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-gotham-bold bg-orange-50 text-[#C2580E] border border-orange-200/80">
              <ShieldCheck size={14} className="text-[#F49853]" />
              {tr('Transparência 2026', '2026 Transparency')}
            </span>
            <a
              href="https://yahhope.com"
              className="px-4 py-2 rounded-xl bg-[#F49853] hover:bg-[#e0853d] text-white text-xs font-gotham-bold flex items-center gap-1.5 transition-all shadow-sm shadow-orange-500/20"
            >
              {tr('Site Oficial', 'Official Site')} <ExternalLink size={13} />
            </a>
            <LanguageSwitcher theme="light" />
          </div>
        </div>
      </header>

      {/* HERO DE BOAS-VINDAS (Identidade Visual YAH Hope da Página Inicial) */}
      <section className="relative overflow-hidden bg-[#F49853] text-white pt-12 pb-28 sm:pt-16 sm:pb-36">
        {/* Photographic Background with YAH Hope Brand Orange Filter */}
        <div className="absolute inset-0 z-0">
          <img
            src="/prestacao_2026_hero.jpg"
            alt={tr('Comunidade atendida pela YAH Hope', 'Community served by YAH Hope')}
            className="w-full h-full object-cover object-center filter contrast-115 brightness-95"
          />
          <div className="absolute inset-0 bg-[#F49853] mix-blend-color opacity-90" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#C2580E]/90 via-[#F49853]/80 to-[#F49853]/60" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#A74404]/75 via-transparent to-black/15" />
          <div
            className="absolute inset-0 opacity-20 pointer-events-none"
            style={{
              backgroundImage: 'url("https://hope.yahchurch.com/wp-content/uploads/2025/09/Pattern-1.png")',
              backgroundRepeat: 'repeat',
              backgroundSize: '360px'
            }}
          />
        </div>

        {/* Concentric Animated Dashed Circles (`circle-effect` igual à Home) */}
        <div className="circle-effect" data-position="center">
          <div className="circle-effect-circle">
            <svg viewBox="0 0 1450 1450" className="w-full h-full">
              <circle cx="725" cy="725" r="720" fill="none" stroke="#FFFFFF" strokeWidth="1.5" strokeDasharray="4,10" opacity="0.35" />
            </svg>
          </div>
          <div className="circle-effect-circle">
            <svg viewBox="0 0 1450 1450" className="w-full h-full">
              <circle cx="725" cy="725" r="720" fill="none" stroke="#EBC878" strokeWidth="1.5" strokeDasharray="6,12" opacity="0.35" />
            </svg>
          </div>
          <div className="circle-effect-circle">
            <svg viewBox="0 0 1450 1450" className="w-full h-full">
              <circle cx="725" cy="725" r="720" fill="none" stroke="#FFFFFF" strokeWidth="1" strokeDasharray="3,8" opacity="0.25" />
            </svg>
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-4 sm:px-6 relative z-10 text-center space-y-5">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/15 border border-white/25 text-[#FFE8B3] text-xs font-gotham-bold uppercase tracking-wider backdrop-blur-xs">
            <Heart size={14} className="text-[#FFE8B3] fill-[#FFE8B3]" />
            {tr('Portal Oficial de Prestação de Contas • Exercício 2026', 'Official Accountability Portal • Fiscal Year 2026')}
          </div>

          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-heading font-black tracking-tight leading-[1.08] max-w-3xl mx-auto text-white drop-shadow-md">
            {displayTitle}
          </h1>

          <p className="text-white/95 text-sm sm:text-lg max-w-2xl mx-auto font-gotham-regular leading-relaxed drop-shadow-xs">
            {displaySubtitle}
          </p>

          {/* Mensagem Especial do Cartão de Agradecimento */}
          <div className="max-w-2xl mx-auto mt-6 bg-white/15 border border-white/25 rounded-3xl p-5 sm:p-6 text-left flex items-start gap-4 backdrop-blur-md shadow-xl shadow-black/10">
            <div className="p-3 rounded-2xl bg-white/20 text-[#FFE8B3] shrink-0 mt-0.5">
              <QrCode size={22} />
            </div>
            <div>
              <span className="text-[11px] font-gotham-bold uppercase tracking-wider text-[#FFE8B3] block mb-1">
                {tr('Você veio pelo Cartão de Agradecimento?', 'Did you arrive via the Thank-You Card?')}
              </span>
              <p className="text-xs sm:text-sm text-white/95 leading-relaxed font-gotham-regular">
                {displayThankYouMessage}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CONTEÚDO PRINCIPAL (Sobreposição igual aos cards da Home) */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 -mt-16 sm:-mt-20 pb-20 space-y-10 relative z-20">
        {/* AVISO QUANDO AINDA EM ESTRUTURAÇÃO */}
        {!showNumbers && (
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-orange-200 shadow-2xl shadow-orange-950/10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-orange-50 text-[#F49853] border border-orange-100 flex items-center justify-center shrink-0">
                <Clock size={24} />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-gotham-bold uppercase tracking-wider bg-orange-50 text-[#C2580E] border border-orange-200">
                    {tr(`Caminho Oficial Registrado • ${ACCOUNTABILITY_2026_DOMAIN}`, `Official Registered Domain • ${ACCOUNTABILITY_2026_DOMAIN}`)}
                  </span>
                </div>
                <h2 className="text-lg sm:text-xl font-heading font-black text-slate-900">
                  {tr('Demonstrativo Financeiro 2026 em Fase de Consolidação', '2026 Financial Statement Under Consolidation')}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 font-gotham-light leading-relaxed max-w-2xl">
                  {tr(
                    `Este endereço oficial (${ACCOUNTABILITY_2026_DOMAIN}) já está ativo para os cartões de agradecimento da YAH Hope. Os relatórios detalhados de entradas, saídas, posição de caixa e execução de cada projeto são atualizados periodicamente pela nossa equipe financeira abaixo.`,
                    `This official address (${ACCOUNTABILITY_2026_DOMAIN}) is now active for YAH Hope thank-you cards. Detailed reports on income, expenses, cash balance, and project execution are updated periodically by our finance team below.`
                  )}
                </p>
              </div>
            </div>

            <a
              href="https://yahhope.com/portal/login"
              className="px-5 py-3 rounded-2xl bg-[#F49853] hover:bg-[#e0853d] text-white text-xs font-gotham-bold flex items-center gap-2 shrink-0 transition-all shadow-md shadow-orange-500/20"
            >
              {tr('Acessar Portal do Apoiador', 'Access Supporter Portal')} <ArrowUpRight size={15} />
            </a>
          </div>
        )}

        {/* CARTA DE AGRADECIMENTO & RETROSPECTIVA 2026 + CARROSSEL FLUTUANTE DE FOTOS */}
        <section className="bg-white rounded-3xl p-6 sm:p-10 border border-orange-100 shadow-2xl shadow-orange-950/5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Coluna Esquerda: Carta de Gratidão */}
            <div className="lg:col-span-6 space-y-4">
              <div className="w-10 h-1 rounded-full bg-[#F49853]" />
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-[11px] font-gotham-bold uppercase tracking-wider bg-orange-50 text-[#C2580E] border border-orange-200/80">
                <Heart size={13} className="text-[#F49853] fill-[#F49853]" />
                {tr('Gratidão • Retrospectiva 2026', 'Gratitude • 2026 Year in Review')}
              </div>

              <h2 className="text-2xl sm:text-3xl font-heading font-black text-slate-900 tracking-tight leading-tight">
                {tr(
                  'Obrigado por caminhar conosco e transformar 2026 em um ano de esperança real',
                  'Thank you for walking with us and turning 2026 into a year of real hope'
                )}
              </h2>

              <div className="space-y-3 text-sm sm:text-base text-slate-600 font-gotham-light leading-relaxed">
                <p>
                  {tr(
                    '2026 foi um ano de consolidação, fé prática e cuidado diário. Cada recurso confiado à YAH Hope — por meio de padrinhos, mantenedores mensais e doações pontuais — se transformou em alimento na mesa, acompanhamento nutricional na Casa Nutri, visitas às famílias e suporte contínuo em Moçambique.',
                    '2026 was a year of consolidation, practical faith, and daily care. Every resource entrusted to YAH Hope — through sponsors, monthly supporters, and one-time gifts — became food on the table, nutritional care at Casa Nutri, home visits, and ongoing support in Mozambique.'
                  )}
                </p>
                <p>
                  {tr(
                    'Mais do que números em uma planilha, cada valor abaixo representa vidas alcançadas com dignidade e respeito. Agradecemos profundamente a cada pessoa e família que acreditou nessa missão e nos permitiu prestar contas com total clareza.',
                    'More than numbers on a spreadsheet, every figure below represents lives reached with dignity and respect. We deeply thank every person and family who believed in this mission and enabled us to report with complete clarity.'
                  )}
                </p>
              </div>
            </div>

            {/* Coluna Direita: Card Flutuante Empilhado (Carrossel Editorial) */}
            <div className="lg:col-span-6 pl-3 sm:pl-5 pr-4 sm:pr-6 pb-4">
              <div className="relative max-w-[440px] mx-auto">
                {/* Camadas empilhadas de fundo (efeito card flutuante da referência) */}
                <div className="absolute inset-0 translate-x-4 translate-y-4 rounded-2xl bg-orange-50/80 border border-orange-200/50 pointer-events-none" />
                <div className="absolute inset-0 translate-x-2 translate-y-2 rounded-2xl bg-orange-100/70 border border-orange-200/80 pointer-events-none" />

                {/* Card Principal da Foto (sem corte, com fundo desfocado suave) */}
                <div className="relative rounded-2xl overflow-hidden shadow-2xl border border-orange-100 bg-slate-900 aspect-[4/5] group">
                  <img
                    src={galleryPhotos[carouselIdx].src}
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-50 pointer-events-none"
                  />
                  <img
                    src={galleryPhotos[carouselIdx].src}
                    alt={galleryPhotos[carouselIdx].alt}
                    onClick={() => setSelectedPhoto(galleryPhotos[carouselIdx])}
                    className="relative z-10 w-full h-full object-contain transition-all duration-700 cursor-pointer group-hover:scale-[1.02]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-black/15 pointer-events-none z-10" />

                  {/* Contador no topo direito (01 / 07) */}
                  <div className="absolute top-3.5 right-3.5 z-10 px-3 py-1 rounded-lg bg-slate-950/65 backdrop-blur-md border border-white/15 text-white text-[11px] font-mono font-bold tracking-widest">
                    {String(carouselIdx + 1).padStart(2, '0')} / {String(galleryPhotos.length).padStart(2, '0')}
                  </div>

                  {/* Controles Prev / Next no canto inferior direito */}
                  <div className="absolute bottom-4 right-4 z-20 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCarouselIdx((prev) => (prev === 0 ? galleryPhotos.length - 1 : prev - 1))}
                      className="w-9 h-9 rounded-full bg-white/95 hover:bg-white text-[#F49853] shadow-lg border border-orange-100 flex items-center justify-center transition-all hover:scale-105 active:scale-95 cursor-pointer"
                      aria-label={tr('Foto anterior', 'Previous photo')}
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCarouselIdx((prev) => (prev + 1) % galleryPhotos.length)}
                      className="w-9 h-9 rounded-full bg-white/95 hover:bg-white text-[#F49853] shadow-lg border border-orange-100 flex items-center justify-center transition-all hover:scale-105 active:scale-95 cursor-pointer"
                      aria-label={tr('Próxima foto', 'Next photo')}
                    >
                      <ChevronRight size={18} />
                    </button>
                  </div>
                </div>

                {/* Etiqueta Flutuante no Canto Inferior Esquerdo (Padrão Referência + YAH Hope) */}
                <div className="absolute -left-3 sm:-left-5 bottom-5 z-20 bg-white/95 backdrop-blur-md shadow-xl border border-orange-100 rounded-xl px-4 py-2.5 sm:py-3 flex items-stretch gap-3 max-w-[78%] sm:max-w-[72%]">
                  <div className="w-1 rounded-full bg-[#F49853] shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[9px] sm:text-[10px] font-gotham-bold uppercase tracking-widest text-slate-400 block truncate">
                      {galleryPhotos[carouselIdx].eyebrow}
                    </span>
                    <span className="text-xs sm:text-sm font-heading font-black text-slate-900 block leading-snug truncate">
                      {galleryPhotos[carouselIdx].title}
                    </span>
                  </div>
                </div>
              </div>

              {/* Miniaturas clicáveis abaixo do card empilhado */}
              <div className="flex items-center justify-center gap-2 mt-7 max-w-[440px] mx-auto">
                {galleryPhotos.map((photo, idx) => (
                  <button
                    key={photo.src}
                    type="button"
                    onClick={() => setCarouselIdx(idx)}
                    className={cn(
                      'w-10 h-10 sm:w-11 sm:h-11 rounded-xl overflow-hidden border-2 transition-all cursor-pointer shrink-0',
                      carouselIdx === idx
                        ? 'border-[#F49853] ring-2 ring-[#F49853]/30 scale-105 shadow-md'
                        : 'border-orange-100 opacity-60 hover:opacity-100'
                    )}
                    title={photo.title}
                  >
                    <img
                      src={photo.src}
                      alt={photo.alt}
                      className="w-full h-full object-cover object-top"
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SELETOR DE PERÍODO QUANDO PUBLICADO */}
        {showNumbers && (
          <div className="flex flex-wrap items-center justify-between gap-4 bg-[#FFFBF7] p-4 sm:p-5 rounded-3xl border border-orange-100 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-orange-50 text-[#F49853] border border-orange-100">
                <FileCheck2 size={18} />
              </div>
              <div>
                <h2 className="text-sm font-heading font-black text-slate-900">{tr('Balancete de Transparência em Tempo Real', 'Real-Time Transparency Balance Sheet')}</h2>
                <p className="text-xs text-slate-500 font-gotham-light">{tr('Dados sincronizados diretamente com a Central Financeira YAH Hope', 'Data synced directly with the YAH Hope Finance Hub')}</p>
              </div>
            </div>

            <div className="inline-flex items-center px-4 py-1.5 rounded-xl bg-[#F49853] text-white text-xs font-gotham-bold shadow-xs">
              {tr('Exercício 2026', 'Fiscal Year 2026')}
            </div>
          </div>
        )}

        {/* OS 3 PILARES DA PRESTAÇÃO DE CONTAS: ENTRADA, SAÍDA, CAIXA */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* PILAR 1: NOSSA ENTRADA */}
          <div className="bg-[#FFFBF7] p-6 sm:p-7 rounded-3xl border border-emerald-200/70 shadow-lg hover:shadow-xl transition-all flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-emerald-50 text-emerald-600 rounded-2xl">
                  <TrendingUp size={24} />
                </div>
                <span className="px-3 py-1 rounded-full text-[10px] font-gotham-bold uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-200">
                  {tr('1. Nossa Entrada', '1. Our Income')}
                </span>
              </div>

              <p className="text-xs font-gotham-bold uppercase tracking-wider text-slate-400">
                {tr('Total Arrecadado (Doações & Apoios)', 'Total Raised (Donations & Support)')}
              </p>

              {showNumbers ? (
                <p className="text-3xl font-heading font-black text-slate-900 mt-1">
                  R$ {summary.totalIncome.toLocaleString(isEn ? 'en-US' : 'pt-BR', { minimumFractionDigits: 2 })}
                </p>
              ) : (
                <div className="mt-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-gotham-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
                    <Clock size={14} /> {tr('Em consolidação contábil 2026', 'Under 2026 accounting consolidation')}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-6 pt-4 border-t border-slate-200/60 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span className="flex items-center gap-1.5 font-bold">
                  <Heart size={12} className="text-rose-500 fill-rose-500" /> {tr('Padrinhos (Cotas):', 'Sponsors (Shares):')}
                </span>
                <strong className="text-slate-900">
                  {showNumbers
                    ? `R$ ${summary.padrinhosIncome.toLocaleString(isEn ? 'en-US' : 'pt-BR', { minimumFractionDigits: 2 })}`
                    : tr('Registrado', 'Recorded')}
                </strong>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span className="flex items-center gap-1.5 font-bold">
                  <Repeat size={12} className="text-blue-500" /> {tr('Mantenedores Mensais:', 'Monthly Supporters:')}
                </span>
                <strong className="text-slate-900">
                  {showNumbers
                    ? `R$ ${summary.mantenedoresIncome.toLocaleString(isEn ? 'en-US' : 'pt-BR', { minimumFractionDigits: 2 })}`
                    : tr('Registrado', 'Recorded')}
                </strong>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span className="flex items-center gap-1.5 font-bold">
                  <DollarSign size={12} className="text-emerald-600" /> {tr('Doações & Ofertas:', 'Donations & Gifts:')}
                </span>
                <strong className="text-slate-900">
                  {showNumbers
                    ? `R$ ${summary.doacoesIncome.toLocaleString(isEn ? 'en-US' : 'pt-BR', { minimumFractionDigits: 2 })}`
                    : tr('Registrado', 'Recorded')}
                </strong>
              </div>
            </div>
          </div>

          {/* PILAR 2: NOSSA SAÍDA */}
          <div className="bg-[#FFFBF7] p-6 sm:p-7 rounded-3xl border border-rose-200/70 shadow-lg hover:shadow-xl transition-all flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-rose-50 text-rose-600 rounded-2xl">
                  <TrendingDown size={24} />
                </div>
                <span className="px-3 py-1 rounded-full text-[10px] font-gotham-bold uppercase tracking-wider bg-rose-50 text-rose-800 border border-rose-200">
                  {tr('2. Nossa Saída', '2. Our Expenses')}
                </span>
              </div>

              <p className="text-xs font-gotham-bold uppercase tracking-wider text-slate-400">
                {tr('Custos & Investimento Social Executado', 'Costs & Social Investment Executed')}
              </p>

              {showNumbers ? (
                <p className="text-3xl font-heading font-black text-rose-600 mt-1">
                  R$ {summary.totalExpense.toLocaleString(isEn ? 'en-US' : 'pt-BR', { minimumFractionDigits: 2 })}
                </p>
              ) : (
                <div className="mt-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-gotham-bold text-rose-700 bg-rose-50 px-3 py-1.5 rounded-xl border border-rose-200">
                    <Clock size={14} /> {tr('Em consolidação contábil 2026', 'Under 2026 accounting consolidation')}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-6 pt-4 border-t border-slate-200/60 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span className="font-bold">{tr('Repassado aos Projetos:', 'Transferred to Projects:')}</span>
                <strong className="text-slate-900">
                  {showNumbers
                    ? `R$ ${summary.totalRepassed.toLocaleString(isEn ? 'en-US' : 'pt-BR', { minimumFractionDigits: 2 })}`
                    : tr('Auditado por projeto', 'Audited per project')}
                </strong>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span className="font-bold">{tr('Aplicação Direta:', 'Direct Allocation:')}</span>
                <strong className="text-emerald-700">{tr('Nutrição, Saúde e Operação', 'Nutrition, Health & Operations')}</strong>
              </div>
            </div>
          </div>

          {/* PILAR 3: QUANTO TEMOS EM CAIXA (Padrão Laranja YAH Hope) */}
          <div className="bg-gradient-to-br from-[#F49853] via-[#e6833c] to-[#C2580E] p-6 sm:p-7 rounded-3xl text-white shadow-xl shadow-orange-500/20 flex flex-col justify-between relative overflow-hidden">
            <div className="relative z-10">
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-white/20 text-[#FFE8B3] rounded-2xl">
                  <Wallet size={24} />
                </div>
                <span className="px-3 py-1 rounded-full text-[10px] font-gotham-bold uppercase tracking-wider bg-white/20 text-[#FFE8B3] border border-white/25">
                  {tr('3. Quanto Temos em Caixa', '3. Cash Balance')}
                </span>
              </div>

              <p className="text-xs font-gotham-bold uppercase tracking-wider text-white/85">
                {tr('Saldo Total Consolidado em Caixa', 'Total Consolidated Cash Balance')}
              </p>

              {showNumbers ? (
                <p className="text-3xl font-heading font-black text-white mt-1 drop-shadow-xs">
                  R$ {summary.consolidatedCash.toLocaleString(isEn ? 'en-US' : 'pt-BR', { minimumFractionDigits: 2 })}
                </p>
              ) : (
                <div className="mt-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-gotham-bold text-[#FFE8B3] bg-white/15 px-3 py-1.5 rounded-xl border border-white/25">
                    <Clock size={14} /> {tr('Em consolidação contábil 2026', 'Under 2026 accounting consolidation')}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-6 pt-4 border-t border-white/20 space-y-2 text-xs relative z-10">
              <div className="flex items-center justify-between text-white/90">
                <span className="font-medium">{tr('Caixa Central Livre:', 'Unrestricted Central Cash:')}</span>
                <strong className="text-white">
                  {showNumbers
                    ? `R$ ${summary.centralCash.toLocaleString(isEn ? 'en-US' : 'pt-BR', { minimumFractionDigits: 2 })}`
                    : tr('Reserva Institucional', 'Institutional Reserve')}
                </strong>
              </div>
              <div className="flex items-center justify-between text-white/90">
                <span className="font-medium">{tr('Saldo Alocado nos Projetos:', 'Allocated Project Balance:')}</span>
                <strong className="text-[#FFE8B3]">
                  {showNumbers
                    ? `R$ ${summary.projectsCash.toLocaleString(isEn ? 'en-US' : 'pt-BR', { minimumFractionDigits: 2 })}`
                    : tr('Fundo de Execução', 'Execution Fund')}
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* PILAR 4: CADA PROJETO EXECUTADO */}
        <section className="bg-white rounded-3xl p-6 sm:p-10 border border-orange-100 shadow-xl shadow-orange-950/5 space-y-6 relative overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-orange-100 pb-6 relative z-10">
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-gotham-bold uppercase tracking-wider bg-orange-50 text-[#C2580E] border border-orange-200/80 mb-2">
                <Layers size={12} className="text-[#F49853]" /> {tr('4. Projetos Executados', '4. Executed Projects')}
              </span>
              <h2 className="text-2xl sm:text-3xl font-heading font-black text-slate-900 tracking-tight">
                {tr('Cada Projeto Executado pela YAH Hope', 'Every Project Executed by YAH Hope')}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 font-gotham-light mt-1">
                {tr(
                  'Veja para onde os recursos são direcionados e o impacto gerado em cada frente de atuação.',
                  'See where resources are directed and the impact generated across each area of action.'
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative z-10">
            {summary.executedProjects.map((proj) => {
              const isNutri = proj.id === 'nutrition';
              return (
                <div
                  key={proj.id}
                  className={cn(
                    'rounded-3xl p-6 border flex flex-col justify-between transition-all hover:shadow-lg',
                    isNutri ? 'border-emerald-200/80 bg-[#FFFBF7]' : 'border-orange-100 bg-[#FFFBF7]'
                  )}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <div className="flex items-center gap-3">
                        <div
                          className={cn(
                            'w-12 h-12 rounded-2xl flex items-center justify-center shrink-0',
                            isNutri ? 'bg-emerald-100 text-emerald-700' : 'bg-orange-100 text-[#C2580E]'
                          )}
                        >
                          <Building2 size={22} />
                        </div>
                        <div>
                          <span className="text-[10px] font-gotham-bold uppercase tracking-wider text-[#F49853] block">
                            {proj.category}
                          </span>
                          <h3 className="text-base sm:text-lg font-heading font-black text-slate-900">{proj.name}</h3>
                        </div>
                      </div>

                      <span className="px-2.5 py-1 rounded-full text-[10px] font-gotham-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 shrink-0">
                        ✓ {proj.status}
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-600 font-gotham-light leading-relaxed mb-5">{proj.description}</p>
                  </div>

                  <div className="bg-white rounded-2xl p-4 border border-orange-100 grid grid-cols-3 gap-3">
                    <div>
                      <span className="text-[10px] font-gotham-bold uppercase tracking-wider text-slate-400 block">
                        {tr('Recursos Repassados', 'Transferred Funds')}
                      </span>
                      <span className="text-sm sm:text-base font-heading font-black text-emerald-700 mt-0.5 block">
                        {showNumbers
                          ? `R$ ${proj.repassedAmt.toLocaleString(isEn ? 'en-US' : 'pt-BR', { minimumFractionDigits: 2 })}`
                          : tr('Em consolidação', 'Consolidating')}
                      </span>
                    </div>
                    <div className="border-l border-orange-100 pl-3">
                      <span className="text-[10px] font-gotham-bold uppercase tracking-wider text-slate-400 block">
                        {tr('Despesas Executadas', 'Executed Expenses')}
                      </span>
                      <span className="text-sm sm:text-base font-heading font-black text-slate-900 mt-0.5 block">
                        {showNumbers
                          ? `R$ ${proj.spentAmt.toLocaleString(isEn ? 'en-US' : 'pt-BR', { minimumFractionDigits: 2 })}`
                          : tr('Em consolidação', 'Consolidating')}
                      </span>
                    </div>
                    <div className="border-l border-orange-100 pl-3">
                      <span className="text-[10px] font-gotham-bold uppercase tracking-wider text-slate-400 block">
                        {tr('Em Caixa', 'Cash Balance')}
                      </span>
                      <span className={cn(
                        'text-sm sm:text-base font-heading font-black mt-0.5 block',
                        proj.cashBalance >= 0 ? 'text-[#C2580E]' : 'text-rose-600'
                      )}>
                        {showNumbers
                          ? `R$ ${proj.cashBalance.toLocaleString(isEn ? 'en-US' : 'pt-BR', { minimumFractionDigits: 2 })}`
                          : tr('Em consolidação', 'Consolidating')}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* GASTOS POR CATEGORIA */}
        {config.showCategoriesBreakdown !== false && summary.categoryExpenses.length > 0 && (
          <section className="bg-white rounded-3xl p-6 sm:p-10 border border-orange-100 shadow-xl shadow-orange-950/5 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-orange-100 pb-6">
              <div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-gotham-bold uppercase tracking-wider bg-orange-50 text-[#C2580E] border border-orange-200/80 mb-2">
                  <Tag size={12} className="text-[#F49853]" /> {tr('Aplicação por Categoria', 'Allocation by Category')}
                </span>
                <h2 className="text-2xl sm:text-3xl font-heading font-black text-slate-900 tracking-tight">
                  {tr('Para Onde Foi Cada Centavo', 'Where Every Cent Went')}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 font-gotham-light mt-1">
                  {tr(
                    'Detalhamento transparente dos gastos efetivados distribuídos por categoria de aplicação.',
                    'Transparent breakdown of executed expenses distributed by allocation category.'
                  )}
                </p>
              </div>
              {showNumbers && (
                <div className="text-left sm:text-right bg-[#FFFBF7] px-4 py-2.5 rounded-2xl border border-orange-100 shrink-0">
                  <span className="text-[10px] font-gotham-bold uppercase tracking-wider text-slate-400 block">
                    {tr('Total Executado', 'Total Executed')}
                  </span>
                  <span className="text-lg font-heading font-black text-rose-600">
                    R$ {summary.totalExpense.toLocaleString(isEn ? 'en-US' : 'pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {summary.categoryExpenses.map((cat) => (
                <div
                  key={cat.id}
                  className="bg-[#FFFBF7] rounded-2xl p-4 sm:p-5 border border-orange-100 space-y-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-heading font-black text-slate-900">{cat.name}</h3>
                      <span className="text-[11px] font-gotham-light text-slate-500">
                        {cat.count} {cat.count === 1 ? tr('lançamento efetivado', 'executed item') : tr('lançamentos efetivados', 'executed items')}
                      </span>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-sm sm:text-base font-heading font-black text-slate-900 block">
                        {showNumbers
                          ? `R$ ${cat.amount.toLocaleString(isEn ? 'en-US' : 'pt-BR', { minimumFractionDigits: 2 })}`
                          : tr('Em consolidação', 'Consolidating')}
                      </span>
                      {showNumbers && (
                        <span className="text-[11px] font-gotham-bold text-[#C2580E]">
                          {cat.percentage}% {tr('do total', 'of total')}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="w-full h-2 bg-orange-100/70 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#F49853] to-[#C2580E] rounded-full transition-all duration-700"
                      style={{ width: `${showNumbers ? Math.max(3, cat.percentage) : 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* VISÃO 2027 & NOSSAS METAS (APÓS OS VALORES) */}
        <section className="bg-gradient-to-br from-orange-50/80 via-[#FFFBF7] to-amber-50/60 rounded-3xl p-6 sm:p-10 border border-orange-200/70 shadow-sm space-y-6">
          <div className="space-y-2 max-w-3xl">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] font-gotham-bold uppercase tracking-wider bg-orange-100 text-[#C2580E] border border-orange-200">
              <Target size={13} className="text-[#F49853]" />
              {tr('Olhando para 2027 • Nossas Metas', 'Looking Ahead to 2027 • Our Goals')}
            </span>
            <h2 className="text-2xl sm:text-3xl font-heading font-black text-slate-900 tracking-tight">
              {tr(
                'O próximo capítulo: mais crianças nutridas, mais previsibilidade e impacto duradouro',
                'The next chapter: more nourished children, greater predictability, and lasting impact'
              )}
            </h2>
            <p className="text-sm sm:text-base text-slate-600 font-gotham-light leading-relaxed">
              {tr(
                'Entramos em 2027 com a base financeira organizada e o compromisso de ampliar nossa capacidade de atendimento sem abrir mão da transparência e da boa mordomia de cada centavo.',
                'We enter 2027 with an organized financial foundation and the commitment to expand our care capacity without compromising transparency and faithful stewardship of every cent.'
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="bg-white rounded-3xl p-6 border border-orange-100 shadow-xs space-y-2">
              <div className="w-8 h-1 rounded-full bg-emerald-500 mb-2" />
              <span className="text-[11px] font-gotham-bold uppercase tracking-wider text-emerald-700 block">
                {tr('Meta 01 • Nutrição & Saúde', 'Goal 01 • Nutrition & Health')}
              </span>
              <h3 className="text-base font-heading font-black text-slate-900">
                {tr('Expandir a Casa Nutri para atender 20 crianças', 'Expand Casa Nutri to care for 20 children')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 font-gotham-light leading-relaxed">
                {tr(
                  'Mudar para um espaço maior e ampliar o atendimento da Casa Nutri para acompanhar 20 crianças e suas famílias regularmente em Moçambique, garantindo suplementação, alimentação e monitoramento clínico contínuo.',
                  'Move to a larger space and expand Casa Nutri to care for 20 children and their families regularly in Mozambique, ensuring supplementation, food security, and ongoing clinical monitoring.'
                )}
              </p>
            </div>

            <div className="bg-white rounded-3xl p-6 border border-orange-100 shadow-xs space-y-2">
              <div className="w-8 h-1 rounded-full bg-[#F49853] mb-2" />
              <span className="text-[11px] font-gotham-bold uppercase tracking-wider text-[#C2580E] block">
                {tr('Meta 02 • Sustentabilidade', 'Goal 02 • Sustainability')}
              </span>
              <h3 className="text-base font-heading font-black text-slate-900">
                {tr('Fortalecer a base de Padrinhos e Mantenedores', 'Strengthen Sponsors & Monthly Supporters')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 font-gotham-light leading-relaxed">
                {tr(
                  'Crescer nossa rede de apoio recorrente para cobrir 100% dos custos fixos mensais dos projetos com previsibilidade e segurança operacional.',
                  'Grow our recurring support network to cover 100% of monthly fixed project costs with predictability and operational stability.'
                )}
              </p>
            </div>

            <div className="bg-white rounded-3xl p-6 border border-orange-100 shadow-xs space-y-2">
              <div className="w-8 h-1 rounded-full bg-amber-500 mb-2" />
              <span className="text-[11px] font-gotham-bold uppercase tracking-wider text-amber-700 block">
                {tr('Meta 03 • Transparência & Futuro', 'Goal 03 • Transparency & Future')}
              </span>
              <h3 className="text-base font-heading font-black text-slate-900">
                {tr('Consolidar novos projetos e relatórios contínuos', 'Consolidate new projects & continuous reporting')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 font-gotham-light leading-relaxed">
                {tr(
                  'Manter a prestação de contas aberta em tempo real ao longo de todo o ano de 2027 e estruturar novas frentes de educação e desenvolvimento comunitário.',
                  'Keep real-time accountability open throughout 2027 and structure new education and community development initiatives.'
                )}
              </p>
            </div>
          </div>
        </section>

        {/* RODAPÉ DE COMPROMISSO E INTEGRIDADE (Padrão Laranja YAH Hope) */}
        <section className="relative overflow-hidden bg-gradient-to-r from-[#C2580E] via-[#F49853] to-[#e0853d] rounded-3xl p-8 sm:p-10 text-white flex flex-col lg:flex-row items-center justify-between gap-6 shadow-xl shadow-orange-500/20">
          <div
            className="absolute inset-0 opacity-15 pointer-events-none"
            style={{
              backgroundImage: 'url("https://hope.yahchurch.com/wp-content/uploads/2025/09/Pattern-1.png")',
              backgroundRepeat: 'repeat',
              backgroundSize: '320px'
            }}
          />
          <div className="space-y-2 text-center lg:text-left max-w-xl relative z-10">
            <div className="inline-flex items-center gap-2 text-[#FFE8B3] text-xs font-gotham-bold uppercase tracking-wider">
              <Sparkles size={15} /> {tr('Compromisso YAH Hope com cada doador', 'YAH Hope Commitment to Every Donor')}
            </div>
            <h3 className="text-xl sm:text-2xl font-heading font-black text-white">
              {tr('Obrigado por transformar vidas conosco em 2026!', 'Thank you for transforming lives with us in 2026!')}
            </h3>
            <p className="text-xs sm:text-sm text-white/95 font-gotham-regular leading-relaxed">
              {tr(
                'Guarde o seu Cartão de Agradecimento. Sempre que quiser consultar a evolução das nossas entradas, saídas, saldo em caixa e projetos executados, basta apontar a câmera do celular para o QR Code ou acessar ',
                'Keep your Thank-You Card. Whenever you wish to check our income, expenses, cash balance, and executed projects, simply scan the QR Code or visit '
              )}
              <strong className="text-[#FFE8B3]">{ACCOUNTABILITY_2026_DOMAIN}</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 shrink-0 relative z-10">
            <a
              href="https://yahhope.com/mantenedor"
              className="px-5 py-3.5 rounded-2xl bg-white hover:bg-[#FFE8B3] text-[#C2580E] font-gotham-bold text-xs sm:text-sm transition-all shadow-md"
            >
              {tr('Conhecer Programa de Mantenedores', 'Explore Monthly Supporter Program')}
            </a>
            <a
              href="https://yahhope.com"
              className="px-5 py-3.5 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-gotham-bold text-xs sm:text-sm transition-all"
            >
              {tr('Voltar ao Site Principal', 'Back to Main Website')}
            </a>
          </div>
        </section>
      </main>

      <PublicFooter />

      {/* Lightbox da Galeria */}
      {selectedPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setSelectedPhoto(null)}
        >
          <div
            className="relative max-w-3xl w-full bg-white rounded-3xl overflow-hidden shadow-2xl border border-orange-100"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedPhoto(null)}
              className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label={tr('Fechar foto', 'Close photo')}
            >
              <X size={18} />
            </button>
            <img
              src={selectedPhoto.src}
              alt={selectedPhoto.alt}
              className="w-full max-h-[80vh] object-contain bg-slate-950"
            />
            <div className="p-4 bg-[#FFFBF7] border-t border-orange-100 text-xs sm:text-sm font-gotham-bold text-slate-800">
              {selectedPhoto.alt}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
