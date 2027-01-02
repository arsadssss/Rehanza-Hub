"use client";

import Link from 'next/link';
import dynamic from 'next/dynamic';
import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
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
} from 'lucide-react';
import { apiFetch } from '@/lib/apiFetch';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

// Reconciliation-driven Intelligence Components
import { MarketplacePulse } from './components/marketplace-pulse';
import { getPulseRows, type PulseRow } from './components/marketplace-pulse-data';
import { WebsiteOrdersPanel } from './components/website-orders-panel';
import { DailyOrdersCard, ReturnsRtoAnalyticsCard } from './components/orders-analytics-cards';
import { ReconciliationSnapshot, ReconciliationBreakdown } from './components/reconciliation-snapshot';
import { ReconciliationAnalyticsSection } from './components/reconciliation-analytics';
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

const PLATFORM_ORDER = ['Amazon', 'Flipkart', 'Meesho', 'Myntra'];
const PLATFORM_LOGO: Record<string, string> = {
  Amazon: '/images/platforms/amazon.svg',
  Flipkart: '/images/platforms/flipkart.svg',
  Meesho: '/images/platforms/meesho.svg',
  Myntra: '/images/platforms/myntra.svg',
};


/** Dono account ke reconciliation summary ko jodo (numeric fields sum,
 *  rate/average fields dobara hisab). Dashboard combined dikhata hai. */
function mergeFinancialSummaries(list: any[]): any {
  const valid = list.filter(Boolean);
  if (valid.length === 0) return null;
  if (valid.length === 1) return valid[0];
  const sumDeep = (a: any, b: any): any => {
    if (typeof a === 'number' && typeof b === 'number') return a + b;
    if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a)) {
      const out: any = { ...a };
      for (const k of Object.keys(b)) out[k] = k in out ? sumDeep(out[k], b[k]) : b[k];
      return out;
    }
    return a ?? b;
  };
  const merged = valid.reduce((acc, cur) => sumDeep(acc, cur));
  // Rate/average fields sum nahi hote — counts se dobara hisab
  const o = merged.orders;
  if (o && o.totalOrders > 0) {
    const rate = (n: number) => Math.round((n / o.totalOrders) * 1000) / 10;
    o.deliveredRate = rate(o.deliveredOrders || 0);
    o.shippedRate = rate(o.shippedOrders || 0);
    o.exchangeRate = rate(o.exchangeOrders || 0);
    o.returnRate = rate(o.returnOrders || 0);
    o.rtoRate = rate(o.rtoOrders || 0);
    o.cancelRate = rate(o.cancelOrders || 0);
  }
  if (typeof merged.averageOrderValue === 'number') {
    merged.averageOrderValue =
      o && o.totalOrders > 0 ? merged.totalSalesInvoice / o.totalOrders : 0;
  }
  if (typeof merged.gstRate === 'number') merged.gstRate = valid[0].gstRate;
  return merged;
}

/** Dono account ke daily trends date-wise jodo. */
function mergeDailyTrends(lists: any[][]): DailyTrendMetric[] {
  const byDate = new Map<string, any>();
  for (const list of lists) {
    for (const d of list || []) {
      const cur = byDate.get(d.date) || {
        date: d.date, orders: 0, revenue: 0, settlement: 0,
        profit: 0, returns: 0, rto: 0, delivered: 0,
      };
      cur.orders += d.orders || 0;
      cur.revenue += d.revenue || 0;
      cur.settlement += d.settlement || 0;
      cur.profit += d.profit || 0;
      cur.returns += d.returns || 0;
      cur.rto += d.rto || 0;
      cur.delivered += d.delivered || 0;
      byDate.set(d.date, cur);
    }
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Left big balance card (reference Total Balance + Wallets row). */
const BalanceCard = ({
  value,
  loading,
  wallets,
  synced,
}: {
  value: number;
  loading: boolean;
  wallets: PlatformWallet[];
  synced: boolean;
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
            <TrendingUp className="h-3 w-3" /> {synced ? 'Synced' : 'Sync pending'}
          </span>
          Total received payouts from both accounts · all-time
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
              Payouts by Platform · All Time <span className="font-medium">| {cells.filter((c) => c.active).length} active{wallets.some((w) => !PLATFORM_ORDER.some((n) => n.toLowerCase() === w.platform?.toLowerCase())) ? ' · Other platform included in total' : ''}</span>
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {cells.map((cell) => (
                <Link
                  key={cell.name}
                  href={`/finance?tab=payouts&platform=${encodeURIComponent(cell.name)}`}
                  className="group rounded-2xl bg-muted/40 px-3.5 py-3.5 transition-all hover:-translate-y-0.5 hover:bg-primary/5"
                >
                  <span className="flex items-center gap-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={PLATFORM_LOGO[cell.name]}
                      alt={`${cell.name} logo`}
                      className={cn('h-7 w-7 shrink-0 rounded-lg object-contain', !cell.active && 'opacity-50 grayscale')}
                      onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                    />
                    <span className="truncate text-[13px] font-bold text-foreground">{cell.name}</span>
                  </span>
                  <span className="mt-2 block truncate text-base font-black text-foreground">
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
  value: number | null;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  variant?: 'black' | 'orange' | 'white';
  loading?: boolean;
  isCurrency?: boolean;
  suffix?: string;
  href?: string;
  /** Real daily series for the mini wave in the card's empty middle space. */
  spark?: number[];
  sparkStroke?: string;
  /** Real detail line shown when no daily series exists (no fake wave). */
  detail?: string;
  /** 0–100 real completion, drawn as a thin bar under the detail line. */
  progress?: number;
}

/** Smooth mini wave (sparkline) from a real series — Catmull-Rom to bezier. */
const Sparkline = ({ data, stroke }: { data: number[]; stroke: string }) => {
  const gid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const w = 100;
  const h = 36;
  const pad = 3;
  const min = Math.min(...data, 0);
  const max = Math.max(...data, 0);
  const span = max - min || 1;
  const pts = data.map((v, i) => [
    pad + (i / (data.length - 1)) * (w - pad * 2),
    h - pad - ((v - min) / span) * (h - pad * 2),
  ] as const);
  const line = pts.reduce((d, pt, i) => {
    if (i === 0) return `M ${pt[0]},${pt[1]}`;
    const [x0, y0] = pts[i - 1];
    const [xm, ym] = pts[Math.max(0, i - 2)];
    const [xn, yn] = pts[Math.min(pts.length - 1, i + 1)];
    const c1x = x0 + (pt[0] - xm) / 6;
    const c1y = y0 + (pt[1] - ym) / 6;
    const c2x = pt[0] - (xn - x0) / 6;
    const c2y = pt[1] - (yn - y0) / 6;
    return `${d} C ${c1x},${c1y} ${c2x},${c2y} ${pt[0]},${pt[1]}`;
  }, '');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id={`spark-${gid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity={0.25} />
          <stop offset="100%" stopColor={stroke} stopOpacity={0.02} />
        </linearGradient>
      </defs>
      <path d={`${line} L ${w - pad},${h} L ${pad},${h} Z`} fill={`url(#spark-${gid})`} stroke="none" />
      <path d={line} fill="none" stroke={stroke} strokeWidth={2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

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
  spark,
  sparkStroke,
  detail,
  progress,
}: SmallCardProps) => {
  const isDark = variant !== 'white';
  const content = (
    <Card className={cn(
      'group relative h-full overflow-hidden transition-all duration-300',
      variant === 'black' && 'finexy-card-black',
      variant === 'orange' && 'finexy-card-orange',
      href && 'cursor-pointer hover:-translate-y-1 hover:shadow-[0_16px_40px_rgba(16,16,16,0.12)]'
    )}>
      <CardContent className="flex h-full flex-col p-3 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <p className={cn('text-[11px] sm:text-[13px] font-semibold', isDark ? 'finexy-sub' : 'text-muted-foreground')}>{title}</p>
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
          <h3 className={cn('mt-1.5 font-headline text-[clamp(16px,5.4vw,26px)] sm:text-[26px] break-words font-black leading-tight tracking-tight', isDark ? '!text-white' : 'text-foreground')}>
            {value === null ? '—' : <AnimatedValue value={value} isCurrency={isCurrency} suffix={suffix} />}
          </h3>
        )}
        {!loading && spark && spark.length >= 2 ? (
          <div className="mt-2 min-h-[26px] sm:mt-3 sm:min-h-[36px] flex-1">
            <Sparkline data={spark} stroke={sparkStroke || (isDark ? '#ffffff' : 'var(--rehanza-chart)')} />
          </div>
        ) : !loading && detail ? (
          <div className="mt-2 sm:mt-3 flex-1">
            <p className={cn('text-[11px] font-semibold', isDark ? 'finexy-sub' : 'text-muted-foreground')}>{detail}</p>
            {typeof progress === 'number' && (
              <div className={cn('mt-2 h-1.5 overflow-hidden rounded-full', isDark ? 'bg-white/15' : 'bg-border/70')}>
                <div
                  className="h-full rounded-full bg-[#087346] animate-progress-grow"
                  style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
                />
              </div>
            )}
          </div>
        ) : null}
        <p className={cn('mt-auto flex items-center gap-1.5 pt-2 sm:pt-3 text-[10px] sm:text-[11px] font-semibold', isDark ? 'finexy-sub' : 'text-muted-foreground')}>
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
  const [isMounted, setIsMounted] = useState(false);
  const [coreLoading, setCoreLoading] = useState(true);
  const [reconLoading, setReconLoading] = useState(true);
  const loading = coreLoading || reconLoading;
  const requestVersion = useRef(0);

  // Operational Data States
  const [summary, setSummary] = useState<any>(null);
  const [activeTasks, setActiveTasks] = useState(0);
  const [taskProgress, setTaskProgress] = useState<{ total: number; completed: number } | null>(null);
  const [totalPaymentReceived, setTotalPaymentReceived] = useState(0);
  const [netCashFlow, setNetCashFlow] = useState(0);
  const [cashFlowDetail, setCashFlowDetail] = useState<{ payouts: number; expenses: number } | null>(null);
  const [platformWallets, setPlatformWallets] = useState<PlatformWallet[]>([]);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [partialData, setPartialData] = useState(false);

  // Reconciliation Intelligence States
  const [reconciliationSummary, setReconciliationSummary] = useState<FinancialSummary | null>(null);
  const [reconciliationBreakdown, setReconciliationBreakdown] = useState<ReconciliationBreakdown | null>(null);
  const [marketplacePulseRows, setMarketplacePulseRows] = useState<PulseRow[] | null>(null);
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
  const periodLabel = useMemo(() => {
    const fmt = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    return `Last 7 Days · ${fmt(last7.fromDate)} – ${fmt(last7.toDate)}`;
  }, [last7]);
  const [chartLabel, setChartLabel] = useState<string>('Latest available data');

  const fetchAllData = useCallback(async (force = false) => {
    const version = ++requestVersion.current;
    const current = () => version === requestVersion.current;
    setCoreLoading(true);
    setReconLoading(true);
    setFetchError(null);
    setFinancialsError(null);
    const url = `/api/dashboard/combined?startDate=${last7.fromDate}&endDate=${last7.toDate}`;
    const getPart = async (part: 'core' | 'reconciliation') => {
      const res = await apiFetch(`${url}&part=${part}`, {
        headers: { 'x-account-id': 'all' },
        ...(force ? { cache: 'no-store' as const } : {}),
      });
      if (!res.ok) throw new Error('Failed to load dashboard data');
      return res.json();
    };

    // Operational cards and reconciliation render independently; neither waits
    // for the slower other part. The server calculations and account scope stay unchanged.
    const core = (async () => {
      try {
        const combined = await getPart('core');
        if (!current()) return;
        if (combined.dashboard && combined.payments?.success) setLastSyncedAt(new Date());
        if (!combined.dashboard || !combined.payments?.success) {
          setFetchError('Some dashboard totals could not be loaded. Please retry.');
        }
      // 1. Operational Dashboard data
      {
        const d = combined.dashboard;
        if (d) {
          setSummary(d.summary);
          setNetCashFlow(d.netCashFlow || 0);
          setCashFlowDetail({ payouts: Number(d.totalPaymentReceived || 0), expenses: Number(d.totalExpenses || 0) });
          if (typeof d.activeTasks === 'number') {
            setActiveTasks(d.activeTasks);
          } else if (d.taskProgress?.overall) {
            setActiveTasks((d.taskProgress.overall.total || 0) - (d.taskProgress.overall.completed || 0));
          }
          if (d.taskProgress?.overall) {
            setTaskProgress({
              total: d.taskProgress.overall.total || 0,
              completed: d.taskProgress.overall.completed || 0,
            });
          }
        }
      }

      // 4b. Dono account total payout (balance card headline)
      {
        const b = combined.payments;
        if (b && b.success) {
          setTotalPaymentReceived(Number(b.total_received || 0));
          if (Array.isArray(b.by_platform)) setPlatformWallets(b.by_platform);
        }
      }

      } catch (error: any) {
        if (!current()) return;
        setFetchError(error.message || 'Failed to load dashboard data');
        toast({ variant: 'destructive', title: 'Intelligence Offline', description: error.message });
      } finally {
        if (current()) setCoreLoading(false);
      }
    })();
    const reconciliation = (async () => {
      try {
        const combined = await getPart('reconciliation');
        if (!current()) return;
        const accounts: { id: string; label: string; aliasIds?: string[] }[] = Array.isArray(combined.accounts)
          ? combined.accounts : [];
        setMarketplacePulseRows(getPulseRows(accounts.flatMap((account) => account.aliasIds?.length ? account.aliasIds : [account.id]),
          Array.isArray(combined.financials) ? combined.financials : []));
      // 2. Reconciliation Financials — dono account jod kar (combined),
      //    saath me account-wise + platform-wise breakdown bhi rakho.
      {
        const entries: { accountId: string; accountLabel: string; platform: string; summary: any; partial?: boolean }[] =
          (Array.isArray(combined.financials) ? combined.financials : []).map((e: any) => ({
            accountId: String(e.accountId || ''),
            accountLabel: e.accountLabel,
            partial: !!e.partial,
            platform: e.platform,
            summary: e.summary || null,
          }));
        let label: string | null = null;
        for (const e of (Array.isArray(combined.financials) ? combined.financials : [])) {
          if (e.period?.label) label = e.period.label;
        }
        const summaries = entries.map((e) => e.summary).filter(Boolean);
        setPartialData(entries.some((e: any) => e.partial) || accounts.length < 2);
        if (summaries.length > 0) {
          setReconciliationSummary(mergeFinancialSummaries(summaries));
          setReconciliationBreakdown({
            accounts: accounts.map((account) => ({
              label: account.label,
              accountId: account.id,
              summary: mergeFinancialSummaries(
                entries.filter((e) => (account.aliasIds?.length ? account.aliasIds : [account.id]).includes(e.accountId)).map((e) => e.summary)
              ),
            })),
            platforms: PLATFORM_ORDER.map((platform) => ({
              label: platform,
              platform,
              summary: mergeFinancialSummaries(
                entries.filter((e) => e.platform === platform).map((e) => e.summary)
              ),
            })),
          });
          setFinancialsError(null);
        } else {
          setFinancialsError('Reconciliation financials API unavailable');
        }
      }

      // 3. Reconciliation Daily Analytics — dono account date-wise jod kar.
      let trends: DailyTrendMetric[] = [];
      {
        const lists: any[][] = (Array.isArray(combined.dailyAnalytics) ? combined.dailyAnalytics : [])
          .map((e: any) => e.dailyTrends || []);
        trends = mergeDailyTrends(lists);
      }
      const active = trends.filter((d) => (d.revenue || 0) !== 0 || (d.settlement || 0) !== 0 || (d.profit || 0) !== 0);
      setChartLabel(active.length > 0 ? 'Reconciliation daily data' : 'No data');
      setReconciliationDailyTrends(trends);

      } catch (error: any) {
        if (current()) setFinancialsError(error.message || 'Reconciliation financials API unavailable');
      } finally {
        if (current()) setReconLoading(false);
      }
    })();
    await Promise.all([core, reconciliation]);
  }, [toast, last7]);

  useEffect(() => {
    setIsMounted(true);
    fetchAllData();
    return () => { requestVersion.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const returnsRtoUnits =
    (reconciliationSummary?.orders.returnOrders || 0) +
    (reconciliationSummary?.orders.rtoOrders || 0);
  const sparkTail = useMemo(() => {
    const byDate = new Map(reconciliationDailyTrends.map((d) => [d.date, d]));
    const rows: DailyTrendMetric[] = [];
    const cursor = new Date(last7.fromDate + 'T00:00:00');
    const end = new Date(last7.toDate + 'T00:00:00');
    while (cursor <= end) {
      const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
      rows.push(byDate.get(key) || ({ date: key, orders: 0, revenue: 0, settlement: 0, profit: 0, returns: 0, rto: 0, delivered: 0 } as DailyTrendMetric));
      cursor.setDate(cursor.getDate() + 1);
    }
    return rows;
  }, [reconciliationDailyTrends, last7]);
  const profitSpark = sparkTail.map((d) => d.profit || 0);
  const returnsSpark = sparkTail.map((d) => (d.returns || 0) + (d.rto || 0));
  const returnsRtoRate = reconciliationSummary?.orders.totalOrders
    ? Math.round(((returnsRtoUnits / reconciliationSummary.orders.totalOrders) * 100 + Number.EPSILON) * 10) / 10
    : 0;

  // QA-06: dashboard reconciliation cards are Both accounts + All
  // platforms over last7 — carry that exact scope in the drilldown link.
  const reconScopeHref = `/finance?tab=reconciliation&account=all&platform=all&startDate=${last7.fromDate}&endDate=${last7.toDate}`;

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
              <span className={cn("mr-2 h-2 w-2 rounded-full", fetchError || financialsError ? "bg-rose-500" : "bg-emerald-500 animate-pulse")} />
              {loading ? 'Syncing' : fetchError || financialsError ? 'Sync issue' : lastSyncedAt ? `Synced ${lastSyncedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : 'Not synced'}
            </Badge>
            <Button
              onClick={() => fetchAllData(true)}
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
          <Button size="sm" variant="outline" onClick={() => fetchAllData(true)} className="text-xs">
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Retry
          </Button>
        </div>
      )}

      {partialData && !reconLoading && (
        <div className="flex items-center gap-3 rounded-[1.5rem] border border-amber-500/30 bg-amber-500/10 p-4 text-amber-700 dark:text-amber-200">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <p className="text-sm font-bold">Partial data: one account or platform could not be loaded, so combined totals may be incomplete.</p>
        </div>
      )}

      {/* Reference mixed grid: 4 + 4 (2x2) + 4 chart / 4 + 8 activities */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
        {/* LEFT big balance card */}
        <CardIn delay={60} className="md:col-span-1 xl:col-span-4">
          <BalanceCard
            value={totalPaymentReceived}
            loading={coreLoading}
            wallets={platformWallets}
            synced={!!lastSyncedAt && !fetchError}
          />
        </CardIn>

        {/* MIDDLE 2x2 small cards */}
        <div className="crm-kpi-grid grid grid-cols-2 gap-2 sm:gap-4 md:col-span-1 xl:col-span-4">
          <CardIn delay={120} className="h-full">
            <SmallCard
              title="Net Cash Flow"
              value={netCashFlow}
              icon={TrendingUp}
              description="Last 7 Days"
              variant="orange"
              loading={coreLoading}
              isCurrency
              detail={cashFlowDetail ? `Payouts ${formatINR(cashFlowDetail.payouts)} · Expenses ${formatINR(cashFlowDetail.expenses)} · Last 7 Days` : 'Payouts minus expenses · Last 7 Days'}
              href="/finance?tab=expenses"
            />
          </CardIn>
          <CardIn delay={180} className="h-full">
            <SmallCard
              title="Net Profit"
              value={reconciliationSummary ? reconciliationSummary.finalPayoutNetProfit : null}
              icon={Target}
              description={!reconciliationSummary && !reconLoading ? 'Reconciliation unavailable' : partialData ? 'Partial data · Last 7 Days' : 'Reconciliation · Last 7 Days'}
              variant="white"
              loading={reconLoading || (coreLoading && !reconciliationSummary)}
              isCurrency
              spark={profitSpark}
              sparkStroke="#10b981"
              detail={reconciliationBreakdown && reconciliationBreakdown.accounts.length > 0
                ? reconciliationBreakdown.accounts
                    .map((a) => `${a.label.replace('Rehanza ', '')} ${a.summary ? formatINR(a.summary.finalPayoutNetProfit) : '—'}`)
                    .join(' · ')
                : `${reconciliationSummary?.orders.totalOrders || 0} orders · Last 7 Days`}
              href={reconScopeHref}
            />
          </CardIn>
          <CardIn delay={240} className="h-full">
            <SmallCard
              title="Imported Returns & RTO"
              value={returnsRtoUnits}
              icon={Undo2}
              description={`${returnsRtoRate}% imported reconciliation · Last 7 Days`}
              variant="white"
              loading={reconLoading}
              suffix=" units"
              spark={returnsSpark}
              sparkStroke="#f43f5e"
              detail={`Imported reconciliation · Returns ${reconciliationSummary?.orders.returnOrders || 0} · RTO ${reconciliationSummary?.orders.rtoOrders || 0}`}
              href={reconScopeHref}
            />
          </CardIn>
          <CardIn delay={300} className="h-full">
            <SmallCard
              title="Active Tasks"
              value={activeTasks}
              icon={Zap}
              description="Pending + in progress · all groups"
              variant="black"
              loading={coreLoading}
              detail={taskProgress && taskProgress.total > 0
                ? `${taskProgress.completed} of ${taskProgress.total} tasks completed`
                : 'No tasks yet'}
              progress={taskProgress && taskProgress.total > 0
                ? (taskProgress.completed / taskProgress.total) * 100
                : undefined}
              href="/tasks?group=all&status=active&view=all"
            />
          </CardIn>
        </div>

        {/* RIGHT chart card */}
        <CardIn delay={360} className="md:col-span-2 xl:col-span-4">
          <DailyFinancialTrends
            dailyTrends={reconciliationDailyTrends}
            loading={reconLoading}
            periodLabel={chartLabel}
          />
        </CardIn>

        {/* Daily Orders + operational Returns & RTO (owner order 2 Jan 2027) */}
        <CardIn delay={390} className="md:col-span-2 xl:col-span-6">
          <DailyOrdersCard />
        </CardIn>
        <CardIn delay={420} className="md:col-span-2 xl:col-span-6">
          <ReturnsRtoAnalyticsCard />
        </CardIn>

        {/* Marketplace Pulse left, Recent Activities right (aligned) */}
        <CardIn delay={420} className="md:col-span-2 xl:col-span-4">
          <MarketplacePulse
            rows={marketplacePulseRows}
            loading={reconLoading}
            error={financialsError}
            coverageLabel={periodLabel}
          />
        </CardIn>

        <CardIn delay={480} className="md:col-span-2 xl:col-span-8">
          <WebsiteOrdersPanel />
        </CardIn>

        {/* Reconciliation sabse bottom, full width */}
        <CardIn delay={540} className="md:col-span-2 xl:col-span-12">
          <ReconciliationSnapshot
            compact
            summary={reconciliationSummary}
            breakdown={reconciliationBreakdown}
            loading={reconLoading}
            periodLabel={periodLabel}
            scopeHref={reconScopeHref}
            error={financialsError}
            onRetry={() => fetchAllData(true)}
          />
        </CardIn>

        {/* Reconciliation Analytics — dedicated section, sabse neeche */}
        <CardIn delay={600} className="md:col-span-2 xl:col-span-12">
          <ReconciliationAnalyticsSection />
        </CardIn>
      </div>
    </div>
  );
}
