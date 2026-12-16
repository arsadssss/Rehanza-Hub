"use client";

import Link from 'next/link';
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
} from 'lucide-react';
import { apiFetch } from '@/lib/apiFetch';
import { resolveActiveAccount, getStoredAccountId, ACTIVE_ACCOUNT_CHANGED_EVENT } from '@/lib/account';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

// Reconciliation-driven Intelligence Components
import { QuickActions } from './components/quick-actions';
import { WebsiteOrdersPanel } from './components/website-orders-panel';
import { ReconciliationSnapshot } from './components/reconciliation-snapshot';
import { DailyFinancialTrends } from './components/daily-financial-trends';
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
    if (start === end) return;
    const totalDuration = 1000;
    const increment = end / (totalDuration / 16);

    const timer = setInterval(() => {
      start += increment;
      if (start >= end) {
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

interface KpiCardProps {
  title: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  variant?: 'black' | 'orange' | 'white';
  loading?: boolean;
  isCurrency?: boolean;
  trend?: number;
  suffix?: string;
  periodLabel?: string;
  href?: string;
}

const KpiCard = ({
  title,
  value,
  icon: Icon,
  description,
  variant = 'white',
  loading = false,
  isCurrency = false,
  trend,
  suffix = "",
  periodLabel,
  href,
}: KpiCardProps) => {
  const isDark = variant !== 'white';
  const cardContent = (
    <Card className={cn(
      "relative h-full overflow-hidden transition-all duration-300 group",
      variant === 'black' && "finexy-card-black",
      variant === 'orange' && "finexy-card-orange",
      href && "cursor-pointer hover:-translate-y-1 hover:shadow-[0_16px_40px_rgba(16,16,16,0.12)]"
    )}>
      <CardContent className="p-6 relative z-10">
        <div className="flex items-start justify-between gap-3">
          <p className={cn("text-[11px] font-black uppercase tracking-[0.14em]", isDark ? "finexy-sub" : "text-muted-foreground")}>{title}</p>
          <div className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-transform group-hover:scale-105",
            isDark ? "bg-white/15 text-white" : "bg-primary/10 text-primary"
          )}>
            <Icon className="h-[18px] w-[18px]" />
          </div>
        </div>
        {loading ? <Skeleton className={cn("h-9 w-28 mt-3", isDark ? "bg-white/20" : "bg-muted")} /> : (
          <div>
            <h2 className={cn("text-[28px] sm:text-[32px] font-black font-headline tracking-tight leading-none mt-2", isDark ? "text-white" : "text-foreground")}>
              <AnimatedValue value={value} isCurrency={isCurrency} suffix={suffix} />
            </h2>
            {periodLabel && (
              <p className={cn("text-xs font-semibold mt-1.5", isDark ? "finexy-sub" : "text-muted-foreground")}>
                {periodLabel}
              </p>
            )}
          </div>
        )}
        <div className="mt-4 flex items-center gap-2">
          {trend !== undefined && trend !== null && (
            <div className={cn(
              "flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-black",
              isDark
                ? "bg-white/15 text-white"
                : trend > 0 ? "bg-emerald-500/10 text-emerald-600" : "bg-rose-500/10 text-rose-600"
            )}>
              {trend > 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
              {Math.abs(trend)}%
            </div>
          )}
          <p className={cn("text-[11px] font-bold", isDark ? "finexy-sub" : "text-muted-foreground")}>{description}</p>
          {href && (
            <ArrowUpRight className={cn("ml-auto h-4 w-4 shrink-0 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5", isDark ? "text-white/70" : "text-muted-foreground")} />
          )}
        </div>
      </CardContent>
    </Card>
  );

  if (href) {
    return (
      <Link href={href} className="block h-full focus:outline-none">
        {cardContent}
      </Link>
    );
  }

  return cardContent;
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
  const [isMounted, setIsMounted] = useState(false);
  const [loading, setLoading] = useState(true);

  // Operational Data States
  const [summary, setSummary] = useState<any>(null);
  const [activeTasks, setActiveTasks] = useState(0);
  const [totalPaymentReceived, setTotalPaymentReceived] = useState(0);
  const [netCashFlow, setNetCashFlow] = useState(0);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Reconciliation Intelligence States
  const [reconciliationSummary, setReconciliationSummary] = useState<FinancialSummary | null>(null);
  const [reconciliationDailyTrends, setReconciliationDailyTrends] = useState<DailyTrendMetric[]>([]);

  const [financialsError, setFinancialsError] = useState<string | null>(null);
  const { isOpen: isAiCopilotOpen, toggleChat: toggleAiCopilot } = useAiChat();

  // Reconciliation Period Filter State - defaults to 'all' for 100% exact parity with Reconciliation page source-of-truth
  const [filter] = useState<ReconciliationDateFilter>({ range: 'all' });
  const [periodLabel, setPeriodLabel] = useState<string>('All Available Data');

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
      if (resolved?.id && resolved.id !== activeAccountId) {
        setActiveAccountId(resolved.id);
      }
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
      if (currentFilter.range) params.set('range', currentFilter.range);
      if (currentFilter.month) params.set('month', currentFilter.month);
      if (currentFilter.year) params.set('year', currentFilter.year.toString());
      if (currentFilter.startDate) params.set('startDate', currentFilter.startDate);
      if (currentFilter.endDate) params.set('endDate', currentFilter.endDate);
      const qs = params.toString() ? `?${params.toString()}` : '';

      // Execute all 5 server-side endpoints concurrently in parallel via allSettled for resilience
      const [dashRes, finRes, dailyRes] = await Promise.allSettled([
        apiFetch('/api/dashboard', { headers }),
        apiFetch(`/api/reconciliation/financials${qs}`, { headers }),
        apiFetch(`/api/reconciliation/daily-analytics${qs}`, { headers }),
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

      // 3. Process Reconciliation Daily Analytics API response
      if (dailyRes.status === 'fulfilled' && dailyRes.value.ok) {
        try {
          const day = await dailyRes.value.json();
          if (day.success) {
            setReconciliationDailyTrends(day.dailyTrends || []);
          }
        } catch (e) {
          console.error('Error parsing daily analytics response:', e);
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
  }, [activeAccountId, toast, filter]);

  useEffect(() => {
    setIsMounted(true);

    async function init() {
      const resolved = await resolveActiveAccount();
      if (resolved?.id) {
        setActiveAccountId(resolved.id);
        fetchAllData(resolved.id);
      } else {
        setLoading(false);
      }
    }
    init();

    const handleAccountInit = (e: any) => {
      const freshId = e?.detail?.id || getStoredAccountId();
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
    <div className="relative mx-auto min-h-screen w-full max-w-[1600px] space-y-6 p-4 font-body sm:p-6 lg:px-8 lg:py-6">
      {/* 1. Greeting header (Finexy) */}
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

      {/* 2. Top KPI Row */}
      <section className="space-y-3">
        <h2 className="font-headline text-lg font-black tracking-tight text-foreground">Key Metrics</h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            title="Total Payment Received"
            value={totalPaymentReceived}
            icon={Wallet}
            description="Received Payouts"
            variant="black"
            loading={loading}
            isCurrency
            href="/finance?tab=payouts"
          />
          <KpiCard
            title="Net Cash Flow"
            value={netCashFlow}
            icon={TrendingUp}
            description="Cash Position"
            variant="orange"
            loading={loading}
            isCurrency
            href="/finance?tab=expenses"
          />
          <KpiCard
            title="Net Profit"
            value={reconciliationSummary ? reconciliationSummary.finalPayoutNetProfit : (summary?.net_profit || 0)}
            icon={Target}
            description="Post-Cost Ledger"
            variant="white"
            loading={loading}
            isCurrency
            trend={(reconciliationSummary?.finalPayoutNetProfit ?? summary?.net_profit ?? 0) >= 0 ? 5 : -5}
            periodLabel={netProfitPeriodLabel}
            href="/finance?tab=reconciliation"
          />
          <KpiCard
            title="Returns & RTO"
            value={returnsRtoUnits}
            icon={Undo2}
            description={`${returnsRtoRate}% Return + RTO`}
            variant="white"
            loading={loading}
            suffix=" units"
            periodLabel={periodLabel}
            href="/finance?tab=reconciliation"
          />
        </div>
      </section>

      {/* 4. Analytics & Operational Deep Dive */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-lg font-black tracking-tight text-foreground">Analytics</h2>
          <Link
            href="/finance?tab=reconciliation#order-performance"
            className="flex items-center gap-1 text-xs font-black text-primary transition-colors hover:opacity-80"
          >
            <span>Deep Analytics</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <DailyFinancialTrends
          dailyTrends={reconciliationDailyTrends}
          loading={loading}
          periodLabel={periodLabel}
        />
      </section>

      {/* 3. Reconciliation Snapshot: Returns & RTO, Order Performance, Settlement & Profit */}
      <section>
        <ReconciliationSnapshot
          summary={reconciliationSummary}
          loading={loading}
          periodLabel={periodLabel}
          error={financialsError}
          onRetry={() => fetchAllData()}
        />
      </section>

      {/* 4b. Rehanza Store — live website orders from the REHANZA API */}
      <WebsiteOrdersPanel />

      {/* 5. Tasks count + Quick Actions */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-lg font-black tracking-tight text-foreground">Tasks & Quick Actions</h2>
          <Link
            href="/tasks"
            className="flex items-center gap-1 text-xs font-black text-primary transition-colors hover:opacity-80"
          >
            <span>View Tasks</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
          <KpiCard
            title="Active Tasks"
            value={activeTasks}
            icon={Zap}
            description="Pending Execution"
            variant="black"
            loading={loading}
            href="/tasks?status=Pending"
          />
          <QuickActions
            onSync={() => fetchAllData()}
            syncing={loading}
          />
        </div>
      </section>
    </div>
  );
}
