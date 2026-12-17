"use client";

import Link from 'next/link';
import dynamic from 'next/dynamic';
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useSession } from 'next-auth/react';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import { formatINR } from '@/lib/format';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  Zap,
  Target,
  AlertCircle,
  Undo2,
  RefreshCw,
  ArrowUpRight,
  ArrowRightLeft,
  ReceiptText,
  ChevronDown,
} from 'lucide-react';
import { apiFetch } from '@/lib/apiFetch';
import { resolveActiveAccount, getStoredAccountId, ACTIVE_ACCOUNT_CHANGED_EVENT, ACTIVE_ACCOUNT_NAME_STORAGE_KEY } from '@/lib/account';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

// Reconciliation-driven Intelligence Components
import { QuickActions } from './components/quick-actions';
import { WebsiteOrdersPanel } from './components/website-orders-panel';
import { ReconciliationSnapshot } from './components/reconciliation-snapshot';
const DailyFinancialTrends = dynamic(
  () => import('./components/daily-financial-trends').then((m) => m.DailyFinancialTrends),
  { ssr: false, loading: () => <Skeleton className="h-full min-h-[240px] w-full" /> }
);
import { AiAssistButton } from '@/components/ai/ai-assist-button';
import { useAiChat } from '@/components/ai/ai-chat-context';

// Reconciliation Types
import {
  FinancialSummary,
  DailyTrendMetric,
  ReconciliationDateFilter,
} from '@/lib/reconciliation/types';

// --- Sub-components ---

const AnimatedValue = ({
  value,
  prefix = "",
  suffix = "",
  isCurrency = false,
}: {
  value: number;
  prefix?: string;
  suffix?: string;
  isCurrency?: boolean;
}) => {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    let start = 0;
    const end = value;
    if (start === end) {
      setDisplayValue(end);
      return;
    }
    const totalDuration = 1000;
    const increment = end / (totalDuration / 16);

    const timer = setInterval(() => {
      start += increment;
      if ((increment > 0 && start >= end) || (increment < 0 && start <= end)) {
        setDisplayValue(end);
        clearInterval(timer);
      } else {
        setDisplayValue(start);
      }
    }, 16);
    return () => clearInterval(timer);
  }, [value]);

  if (isCurrency) return <span>{formatINR(displayValue)}</span>;
  return (
    <span>
      {prefix}
      {Math.floor(displayValue).toLocaleString()}
      {suffix}
    </span>
  );
};

/** Staggered card entrance wrapper (fade + rise), reference motion. */
const CardIn = ({ delay = 0, className, children }: { delay?: number; className?: string; children: React.ReactNode }) => (
  <div className={cn('animate-card-in', className)} style={{ animationDelay: `${delay}ms` }}>
    {children}
  </div>
);

interface PlatformWallet {
  platform: string;
  total: number;
  count: number;
}

const PLATFORM_ORDER = ['Amazon', 'Flipkart', 'Meesho', 'Myntra', 'Website'];

/** Left big balance card (reference Total Balance + Wallets row). */
const BalanceCard = ({
  value,
  loading,
  accountName,
  wallets,
}: {
  value: number;
  loading: boolean;
  accountName: string;
  wallets: PlatformWallet[];
}) => {
  const cells = PLATFORM_ORDER.map((name) => {
    const found = wallets.find((w) => w.platform?.toLowerCase() === name.toLowerCase());
    return { name, total: found?.total ?? 0, active: !!found && found.count > 0 };
  });

  return (
    <Card className="h-full transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_16px_40px_rgba(16,16,16,0.10)]">
      <CardContent className="flex h-full flex-col p-6">
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm font-semibold text-muted-foreground">Total Payout Received (Shop + Lifestyle)</p>
          <span className="inline-flex items-center gap-1 rounded-full bg-muted/60 px-2.5 py-1 text-[11px] font-bold text-foreground">
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[9px] font-black text-white">
              {accountName.charAt(0).toUpperCase()}
            </span>
            <span className="max-w-[110px] truncate">{accountName}</span>
            <ChevronDown className="h-3 w-3 text-muted-foreground" />
          </span>
        </div>

        {loading ? (
          <Skeleton className="mt-3 h-11 w-44 bg-muted" />
        ) : (
          <div className="mt-3 flex items-center gap-3 text-left">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-white">
              <Wallet className="h-6 w-6" />
            </span>
            <h2 className="font-headline text-4xl font-black leading-none tracking-tight text-foreground">
              <AnimatedValue value={value} isCurrency />
            </h2>
          </div>
        )}
        <p className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-black text-emerald-600">
            <TrendingUp className="h-3 w-3" /> Live
          </span>
          Dono account ke total received payouts · all-time
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <Link
            href="/finance?tab=payouts"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#111111] px-4 py-3 text-sm font-bold text-white transition-all hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(16,16,16,0.25)]"
          >
            <ArrowRightLeft className="h-4 w-4" /> View Payouts
          </Link>
          <Link
            href="/finance?tab=expenses"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-muted/60 px-4 py-3 text-sm font-bold text-foreground transition-all hover:-translate-y-0.5 hover:bg-muted"
          >
            <ReceiptText className="h-4 w-4" /> Expenses
          </Link>
        </div>

        <div className="mt-auto pt-6">
          <div className="border-t border-border pt-4">
            <p className="text-xs font-bold text-muted-foreground">
              Platform Wallets · Available Balance (All Time) <span className="font-medium">| {cells.filter((c) => c.active).length} active</span>
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
              {cells.map((cell) => (
                <Link
                  key={cell.name}
                  href="/finance?tab=payouts"
                  className="group rounded-2xl bg-muted/40 px-2.5 py-3 transition-all hover:-translate-y-0.5 hover:bg-primary/5"
                >
                  <span className="flex items-center gap-1.5">
                    <span className={cn(
                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-black text-white',
                      cell.active ? 'bg-primary' : 'bg-zinc-300'
                    )}>
                      {cell.name.charAt(0)}
                    </span>
                    <span className="truncate text-[11px] font-bold text-foreground">{cell.name}</span>
                  </span>
                  <span className="mt-2 block truncate text-[13px] font-black text-foreground">
                    {loading ? '—' : formatINR(cell.total)}
                  </span>
                  <span className={cn(
                    'mt-0.5 flex items-center gap-1 text-[10px] font-bold',
                    cell.active ? 'text-emerald-600' : 'text-muted-foreground'
                  )}>
                    <span className={cn('h-1.5 w-1.5 rounded-full', cell.active ? 'bg-emerald-500' : 'bg-zinc-300')} />
                    {cell.active ? 'Active' : 'Inactive'}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

interface SmallCardProps {
  title: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  variant?: 'black' | 'orange' | 'white';
  loading?: boolean;
  isCurrency?: boolean;
  suffix?: string;
  href?: string;
}

/** Middle 2x2 small cards (reference Total Earnings / Spending / Income / Revenue). */
const SmallCard = ({
  title,
  value,
  icon: Icon,
  description,
  variant = 'white',
  loading = false,
  isCurrency = false,
  suffix = '',
  href,
}: SmallCardProps) => {
  const isDark = variant !== 'white';
  const content = (
    <Card className={cn(
      'group relative h-full overflow-hidden transition-all duration-300',
      variant === 'black' && 'finexy-card-black',
      variant === 'orange' && 'finexy-card-orange',
      href && 'cursor-pointer hover:-translate-y-1 hover:shadow-[0_16px_40px_rgba(16,16,16,0.12)]'
    )}>
      <CardContent className="flex h-full flex-col p-5">
        <div className="flex items-start justify-between gap-2">
          <p className={cn('text-[13px] font-semibold', isDark ? 'finexy-sub' : 'text-muted-foreground')}>{title}</p>
          <span className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-transform group-hover:scale-110',
            isDark ? 'bg-white/15 text-white' : 'bg-muted/70 text-foreground'
          )}>
            <Icon className="h-3.5 w-3.5" />
          </span>
        </div>
        {loading ? (
          <Skeleton className={cn('mt-3 h-8 w-24', isDark ? 'bg-white/20' : 'bg-muted')} />
        ) : (
          <h3 className={cn('mt-1.5 font-headline text-[26px] font-black leading-none tracking-tight', isDark ? '!text-white' : 'text-foreground')}>
            <AnimatedValue value={value} isCurrency={isCurrency} suffix={suffix} />
          </h3>
        )}
        <p className={cn('mt-auto flex items-center gap-1.5 pt-3 text-[11px] font-semibold', isDark ? 'finexy-sub' : 'text-muted-foreground')}>
          <span className={cn(
            'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-black',
            isDark ? 'bg-white/15 text-white' : 'bg-emerald-500/10 text-emerald-600'
          )}>
            <TrendingUp className="h-2.5 w-2.5" />
          </span>
          {description}
          {href && <ArrowUpRight className="ml-auto h-3.5 w-3.5 shrink-0 opacity-60 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />}
        </p>
      </CardContent>
    </Card>
  );
  if (href) {
    return <Link href={href} className="block h-full focus:outline-none">{content}</Link>;
  }
  return content;
};

// --- Main Dashboard Page ---

export default function DashboardPage() {
  const { toast } = useToast();
  const { data: session } = useSession();
  const userName = session?.user?.name || 'Arsad';
  const firstName = userName.split(' ')[0];
  const greetingHour = new Date().getHours();
  const greeting = greetingHour < 12 ? 'Good morning' : greetingHour < 17 ? 'Good afternoon' : 'Good evening';
  const [activeAccountId, setActiveAccountId] = useState<string | null>(null);
  const [accountName, setAccountName] = useState<string>('Rehanza');
  const [isMounted, setIsMounted] = useState(false);
  const [loading, setLoading] = useState(true);

  // Operational Data States
  const [summary, setSummary] = useState<any>(null);
  const [activeTasks, setActiveTasks] = useState(0);
  const [totalPaymentReceived, setTotalPaymentReceived] = useState(0);
  const [netCashFlow, setNetCashFlow] = useState(0);
  const [platformWallets, setPlatformWallets] = useState<PlatformWallet[]>([]);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Reconciliation Intelligence States
  const [reconciliationSummary, setReconciliationSummary] = useState<FinancialSummary | null>(null);
  const [reconciliationDailyTrends, setReconciliationDailyTrends] = useState<DailyTrendMetric[]>([]);

  const [financialsError, setFinancialsError] = useState<string | null>(null);
  const { isOpen: isAiCopilotOpen, toggleChat: toggleAiCopilot } = useAiChat();

  // Home financial cards show LAST 7 DAYS only (owner order 16 Dec 2026);
  // all-time/deep data lives on the Finance page.
  const last7 = useMemo(() => {
    const ist = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const from = new Date(ist);
    from.setDate(ist.getDate() - 6);
    return { fromDate: fmt(from), toDate: fmt(ist) };
  }, []);
  const [filter] = useState<ReconciliationDateFilter>({
    range: 'custom',
    startDate: undefined,
    endDate: undefined,
  } as ReconciliationDateFilter);
  const [periodLabel, setPeriodLabel] = useState<string>('Last 7 Days');
  const [chartLabel, setChartLabel] = useState<string>('Last 7 Days');

  const netProfitPeriodLabel = useMemo(() => {
    if (periodLabel && periodLabel !== 'All Available Data') {
      return periodLabel;
    }
    return format(new Date(), 'MMMM yyyy');
  }, [periodLabel]);

  const fetchAllData = useCallback(async (explicitAccountId?: string, overrideFilter?: ReconciliationDateFilter) => {
    let targetAccountId = explicitAccountId || activeAccountId || getStoredAccountId();
    if (!targetAccountId) {
      const resolved = await resolveActiveAccount();
      targetAccountId = resolved?.id || null;
      if (resolved?.name) setAccountName(resolved.name);
      if (resolved?.id && resolved.id !== activeAccountId) {
        setActiveAccountId(resolved.id);
      }
    } else {
      const storedName = typeof window !== 'undefined'
        ? sessionStorage.getItem(ACTIVE_ACCOUNT_NAME_STORAGE_KEY)
        : null;
      if (storedName) setAccountName(storedName);
    }

    if (!targetAccountId) {
      setLoading(false);
      setFetchError("Unable to resolve active account. Please refresh.");
      return;
    }

    const currentFilter = overrideFilter || filter;

    setLoading(true);
    setFetchError(null);
    setFinancialsError(null);

    try {
      const headers = { 'x-account-id': targetAccountId };

      const params = new URLSearchParams();
      params.set('startDate', last7.fromDate);
      params.set('endDate', last7.toDate);
      const qs = `?${params.toString()}`;
      const rangeQs = `?fromDate=${last7.fromDate}&toDate=${last7.toDate}`;

      // Execute endpoints concurrently via allSettled for resilience
      const [dashRes, finRes, dailyRes, walletsRes, bothRes] = await Promise.allSettled([
        apiFetch(`/api/dashboard${rangeQs}`, { headers }),
        apiFetch(`/api/reconciliation/financials${qs}`, { headers }),
        apiFetch(`/api/reconciliation/daily-analytics${qs}`, { headers }),
        apiFetch(`/api/payments-summary`, { headers }), // wallets = all-time available balance
        apiFetch(`/api/payments-summary?accountId=all`), // dono account total payout
      ]);

      // 1. Process Operational Dashboard API response
      if (dashRes.status === 'fulfilled' && dashRes.value.ok) {
        try {
          const d = await dashRes.value.json();
          setSummary(d.summary);
          setTotalPaymentReceived(d.totalPaymentReceived || 0);
          setNetCashFlow(d.netCashFlow || 0);
          if (typeof d.activeTasks === 'number') {
            setActiveTasks(d.activeTasks);
          } else if (d.taskProgress?.overall) {
            setActiveTasks((d.taskProgress.overall.total || 0) - (d.taskProgress.overall.completed || 0));
          }
        } catch (e) {
          console.error('Error parsing dashboard response:', e);
        }
      }

      // 2. Process Reconciliation Financials API response (support both .summary and .data)
      if (finRes.status === 'fulfilled' && finRes.value.ok) {
        try {
          const f = await finRes.value.json();
          if (f.success) {
            const summaryData = f.summary || f.data || null;
            setReconciliationSummary(summaryData);
            if (f.period?.label) {
              setPeriodLabel(f.period.label);
            }
            setFinancialsError(null);
          } else {
            setFinancialsError(f.message || 'Failed to load reconciliation financials');
          }
        } catch (e) {
          console.error('Error parsing financials response:', e);
          setFinancialsError('Failed to parse financial data');
        }
      } else {
        setFinancialsError('Reconciliation financials API unavailable');
      }

      // 3. Process Reconciliation Daily Analytics API response.
      // Last 7 days me activity na ho to latest available reconciliation
      // trend dikhao (chart khali na rahe), label saaf batao.
      let trends: DailyTrendMetric[] = [];
      if (dailyRes.status === 'fulfilled' && dailyRes.value.ok) {
        try {
          const day = await dailyRes.value.json();
          if (day.success) trends = day.dailyTrends || [];
        } catch (e) {
          console.error('Error parsing daily analytics response:', e);
        }
      }
      const hasActivity = trends.some((d) => (d.revenue || 0) !== 0 || (d.settlement || 0) !== 0 || (d.profit || 0) !== 0);
      if (!hasActivity) {
        try {
          const allRes = await apiFetch(`/api/reconciliation/daily-analytics`, { headers });
          if (allRes.ok) {
            const all = await allRes.json();
            const allTrends: DailyTrendMetric[] = all.success ? (all.dailyTrends || []) : [];
            const active = allTrends.filter((d) => (d.revenue || 0) !== 0 || (d.settlement || 0) !== 0 || (d.profit || 0) !== 0);
            if (active.length > 0) {
              trends = active.slice(-30);
              setChartLabel('Latest available data (Last 7 Days me activity nahi)');
            } else {
              setChartLabel('Last 7 Days');
            }
          }
        } catch (e) {
          console.error('Error fetching fallback daily analytics:', e);
        }
      } else {
        setChartLabel('Last 7 Days');
      }
      setReconciliationDailyTrends(trends);

      // 4b. Dono account total payout (balance card headline)
      if (bothRes.status === 'fulfilled' && bothRes.value.ok) {
        try {
          const b = await bothRes.value.json();
          if (b.success) setTotalPaymentReceived(Number(b.total_received || 0));
        } catch (e) { console.error('Error parsing both-accounts payout:', e); }
      }

      // 4. Platform wallets (balance card mini-row)
      if (walletsRes.status === 'fulfilled' && walletsRes.value.ok) {
        try {
          const w = await walletsRes.value.json();
          if (w.success && Array.isArray(w.by_platform)) {
            setPlatformWallets(w.by_platform);
          }
        } catch (e) {
          console.error('Error parsing payments summary response:', e);
        }
      }

    } catch (error: any) {
      console.error('Failed to load dashboard data:', error);
      setFetchError(error.message || 'Failed to load dashboard data');
      toast({
        variant: 'destructive',
        title: 'Intelligence Offline',
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  }, [activeAccountId, toast, filter, last7]);

  useEffect(() => {
    setIsMounted(true);

    async function init() {
      const resolved = await resolveActiveAccount();
      if (resolved?.id) {
        setActiveAccountId(resolved.id);
        if (resolved.name) setAccountName(resolved.name);
        fetchAllData(resolved.id);
      } else {
        setLoading(false);
      }
    }
    init();

    const handleAccountInit = (e: any) => {
      const freshId = e?.detail?.id || getStoredAccountId();
      if (e?.detail?.name) setAccountName(e.detail.name);
      if (freshId && freshId !== activeAccountId) {
        setActiveAccountId(freshId);
        fetchAllData(freshId);
      }
    };

    window.addEventListener(ACTIVE_ACCOUNT_CHANGED_EVENT, handleAccountInit);
    return () => window.removeEventListener(ACTIVE_ACCOUNT_CHANGED_EVENT, handleAccountInit);
  }, []);

  const returnsRtoUnits =
    (reconciliationSummary?.orders.returnOrders || 0) +
    (reconciliationSummary?.orders.rtoOrders || 0);
  const returnsRtoRate = reconciliationSummary?.orders.totalOrders
    ? Math.round(((returnsRtoUnits / reconciliationSummary.orders.totalOrders) * 100 + Number.EPSILON) * 10) / 10
    : 0;

  if (!isMounted) return null;

  return (
    <div className="relative mx-auto w-full max-w-[1600px] space-y-5 p-4 font-body sm:p-6 lg:px-8 lg:py-6">
      {/* Greeting header (Finexy reference) */}
      <CardIn>
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <h1 className="font-headline text-3xl font-black leading-none tracking-tight text-foreground md:text-4xl">
              {greeting}, {firstName}
            </h1>
            <p className="mt-2 text-sm font-medium text-muted-foreground">
              {format(new Date(), 'EEEE, d MMMM yyyy')} · Stay on top of your store, monitor progress, and track status.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <AiAssistButton
              isOpen={isAiCopilotOpen}
              onClick={toggleAiCopilot}
            />
            <Badge
              variant="outline"
              className="h-11 rounded-full px-4 text-xs font-black uppercase tracking-widest"
            >
              <span className="mr-2 h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              Live Sync
            </Badge>
            <Button
              onClick={() => fetchAllData()}
              variant="outline"
              size="icon"
              className="h-11 w-11"
              title="Refresh dashboard"
            >
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            </Button>
          </div>
        </div>
      </CardIn>

      {fetchError && (
        <div className="flex items-center justify-between rounded-[1.5rem] border border-amber-500/30 bg-amber-500/10 p-4 text-amber-700 dark:text-amber-200">
          <div className="flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-amber-400 shrink-0" />
            <p className="text-sm font-bold">{fetchError}</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => fetchAllData()} className="text-xs">
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Retry
          </Button>
        </div>
      )}

      {/* Reference mixed grid: 4 + 4 (2x2) + 4 chart / 4 + 8 activities */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
        {/* LEFT big balance card */}
        <CardIn delay={60} className="md:col-span-1 xl:col-span-4">
          <BalanceCard
            value={totalPaymentReceived}
            loading={loading}
            accountName={accountName}
            wallets={platformWallets}
          />
        </CardIn>

        {/* MIDDLE 2x2 small cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:col-span-1 xl:col-span-4">
          <CardIn delay={120} className="h-full">
            <SmallCard
              title="Net Cash Flow"
              value={netCashFlow}
              icon={TrendingUp}
              description="Last 7 Days"
              variant="orange"
              loading={loading}
              isCurrency
              href="/finance?tab=expenses"
            />
          </CardIn>
          <CardIn delay={180} className="h-full">
            <SmallCard
              title="Net Profit"
              value={reconciliationSummary ? reconciliationSummary.finalPayoutNetProfit : (summary?.net_profit || 0)}
              icon={Target}
              description="Last 7 Days"
              variant="white"
              loading={loading}
              isCurrency
              href="/finance?tab=reconciliation"
            />
          </CardIn>
          <CardIn delay={240} className="h-full">
            <SmallCard
              title="Returns & RTO"
              value={returnsRtoUnits}
              icon={Undo2}
              description={`${returnsRtoRate}% return + RTO · Last 7 Days`}
              variant="white"
              loading={loading}
              suffix=" units"
              href="/finance?tab=reconciliation"
            />
          </CardIn>
          <CardIn delay={300} className="h-full">
            <SmallCard
              title="Active Tasks"
              value={activeTasks}
              icon={Zap}
              description="Pending execution"
              variant="black"
              loading={loading}
              href="/tasks?status=Pending"
            />
          </CardIn>
        </div>

        {/* RIGHT chart card */}
        <CardIn delay={360} className="md:col-span-2 xl:col-span-4">
          <DailyFinancialTrends
            dailyTrends={reconciliationDailyTrends}
            loading={loading}
            periodLabel={chartLabel}
          />
        </CardIn>

        {/* BOTTOM LEFT: reconciliation progress + quick actions */}
        <div className="flex flex-col gap-4 md:col-span-2 xl:col-span-4">
          <CardIn delay={420}>
            <ReconciliationSnapshot
              compact
              summary={reconciliationSummary}
              loading={loading}
              periodLabel={periodLabel}
              error={financialsError}
              onRetry={() => fetchAllData()}
            />
          </CardIn>
          <CardIn delay={480} className="flex-1">
            <QuickActions
              onSync={() => fetchAllData()}
              syncing={loading}
            />
          </CardIn>
        </div>

        {/* BOTTOM RIGHT: recent activities (website orders) */}
        <CardIn delay={540} className="md:col-span-2 xl:col-span-8">
          <WebsiteOrdersPanel />
        </CardIn>
      </div>
    </div>
  );
}
