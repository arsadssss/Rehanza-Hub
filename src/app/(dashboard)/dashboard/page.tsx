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
} from 'lucide-react';
import { apiFetch } from '@/lib/apiFetch';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

// Reconciliation-driven Intelligence Components
import { QuickActions } from './components/quick-actions';
import { WebsiteOrdersPanel } from './components/website-orders-panel';
import { ReconciliationSnapshot, ReconciliationBreakdown } from './components/reconciliation-snapshot';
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
}: {
  value: number;
  loading: boolean;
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
              Platform Wallets · Available Balance (All Time) <span className="font-medium">| {cells.filter((c) => c.active).length} active</span>
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {cells.map((cell) => (
                <Link
                  key={cell.name}
                  href="/finance?tab=payouts"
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
  value: number;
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
        {!loading && spark && spark.length >= 2 ? (
          <div className="mt-3 min-h-[36px] flex-1">
            <Sparkline data={spark} stroke={sparkStroke || (isDark ? '#ffffff' : '#ff5a1f')} />
          </div>
        ) : !loading && detail ? (
          <div className="mt-3 flex-1">
            <p className={cn('text-[11px] font-semibold', isDark ? 'finexy-sub' : 'text-muted-foreground')}>{detail}</p>
            {typeof progress === 'number' && (
              <div className={cn('mt-2 h-1.5 overflow-hidden rounded-full', isDark ? 'bg-white/15' : 'bg-border/70')}>
                <div
                  className="h-full rounded-full bg-[#ff5a1f] animate-progress-grow"
                  style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
                />
              </div>
            )}
          </div>
        ) : null}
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
  const [isMounted, setIsMounted] = useState(false);
  const [loading, setLoading] = useState(true);

  // Operational Data States
  const [summary, setSummary] = useState<any>(null);
  const [activeTasks, setActiveTasks] = useState(0);
  const [taskProgress, setTaskProgress] = useState<{ total: number; completed: number } | null>(null);
  const [totalPaymentReceived, setTotalPaymentReceived] = useState(0);
  const [netCashFlow, setNetCashFlow] = useState(0);
  const [platformWallets, setPlatformWallets] = useState<PlatformWallet[]>([]);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Reconciliation Intelligence States
  const [reconciliationSummary, setReconciliationSummary] = useState<FinancialSummary | null>(null);
  const [reconciliationBreakdown, setReconciliationBreakdown] = useState<ReconciliationBreakdown | null>(null);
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
  const [periodLabel, setPeriodLabel] = useState<string>('Last 7 Days');
  const [chartLabel, setChartLabel] = useState<string>('Last 7 Days');

  const netProfitPeriodLabel = useMemo(() => {
    if (periodLabel && periodLabel !== 'All Available Data') {
      return periodLabel;
    }
    return format(new Date(), 'MMMM yyyy');
  }, [periodLabel]);

  const fetchAllData = useCallback(async (overrideFilter?: ReconciliationDateFilter) => {
    // Dashboard hamesha DONO account combined dikhata hai (Sir, 17 Dec 2026 —
    // header account switcher hata diya gaya). active_account par depend nahi.
    void overrideFilter;
    setLoading(true);
    setFetchError(null);
    setFinancialsError(null);

    try {
      const params = new URLSearchParams();
      params.set('startDate', last7.fromDate);
      params.set('endDate', last7.toDate);
      const qs = `?${params.toString()}`;
      const rangeQs = `?fromDate=${last7.fromDate}&toDate=${last7.toDate}`;

      // Dashboard + payments accounts par nirbhar nahi hain — accounts
      // ke saath parallel shuru karo. Pehle accounts ka jawab aane tak
      // sab ruka rehta tha (ek poora sequential round trip).
      const dashPromise = apiFetch(`/api/dashboard${rangeQs}`, { headers: { 'x-account-id': 'all' } });
      const bothPromise = apiFetch(`/api/payments-summary?accountId=all`); // dono account total payout + wallets

      // Reconciliation APIs account-wise hain — dono account se lekar jodo.
      // apiFetch se 20s cache + in-flight dedupe milta hai.
      let accounts: { id: string; label: string }[] = [];
      try {
        const accRes = await apiFetch('/api/accounts');
        if (accRes.ok) {
          const accJson = await accRes.json();
          if (accJson.success && Array.isArray(accJson.data)) {
            accounts = accJson.data
              .filter((a: any) => a.id)
              .map((a: any) => ({
                id: String(a.id),
                // DB naam "Rehanza" = Shop account, "Rehanza Lifestyle" = Lifestyle.
                label: /lifestyle/i.test(String(a.name || '')) ? 'Rehanza Lifestyle' : 'Rehanza Shop',
              }));
          }
        }
      } catch { /* neeche fallback */ }

      // Reconciliation APIs account + platform-wise hain — dono account ke
      // chaaro platform (Meesho + Flipkart + Amazon + Myntra) jod kar.
      const reconCombos = accounts.flatMap((account) =>
        PLATFORM_ORDER.map((platform) => ({ id: account.id, accountLabel: account.label, platform }))
      );
      const [dashRes, bothRes, finResults, dailyResults]: [Response, Response, PromiseSettledResult<Response>[], PromiseSettledResult<Response>[]] = await Promise.all([
        dashPromise,
        bothPromise,
        Promise.allSettled(
          reconCombos.map(({ id, platform }) =>
            apiFetch(`/api/reconciliation/financials${qs}&platform=${platform}`, { headers: { 'x-account-id': id } })
          )
        ),
        Promise.allSettled(
          reconCombos.map(({ id, platform }) =>
            apiFetch(`/api/reconciliation/daily-analytics?platform=${platform}`, { headers: { 'x-account-id': id } })
          )
        ),
      ]);

      // 1. Process Operational Dashboard API response
      if (dashRes.ok) {
        try {
          const d = await dashRes.json();
          setSummary(d.summary);
          setNetCashFlow(d.netCashFlow || 0);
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
        } catch (e) {
          console.error('Error parsing dashboard response:', e);
        }
      }

      // 2. Reconciliation Financials — dono account jod kar (combined),
      //    saath me account-wise + platform-wise breakdown bhi rakho.
      {
        const entries: { accountLabel: string; platform: string; summary: any }[] = [];
        let label: string | null = null;
        for (let i = 0; i < finResults.length; i++) {
          const r = finResults[i];
          const combo = reconCombos[i];
          if (!combo) continue;
          let sd: any = null;
          if (r.status === 'fulfilled' && r.value.ok) {
            try {
              const f = await r.value.json();
              if (f.success) {
                sd = f.summary || f.data || null;
                if (f.period?.label) label = f.period.label;
              }
            } catch (e) {
              console.error('Error parsing financials response:', e);
            }
          }
          entries.push({ accountLabel: combo.accountLabel, platform: combo.platform, summary: sd });
        }
        const summaries = entries.map((e) => e.summary).filter(Boolean);
        if (summaries.length > 0) {
          setReconciliationSummary(mergeFinancialSummaries(summaries));
          setReconciliationBreakdown({
            accounts: accounts.map((account) => ({
              label: account.label,
              summary: mergeFinancialSummaries(
                entries.filter((e) => e.accountLabel === account.label).map((e) => e.summary)
              ),
            })),
            platforms: PLATFORM_ORDER.map((platform) => ({
              label: platform,
              summary: mergeFinancialSummaries(
                entries.filter((e) => e.platform === platform).map((e) => e.summary)
              ),
            })),
          });
          if (label) setPeriodLabel(label);
          setFinancialsError(null);
        } else {
          setFinancialsError('Reconciliation financials API unavailable');
        }
      }

      // 3. Reconciliation Daily Analytics — dono account date-wise jod kar.
      let trends: DailyTrendMetric[] = [];
      {
        const lists: any[][] = [];
        for (const r of dailyResults) {
          if (r.status === 'fulfilled' && r.value.ok) {
            try {
              const day = await r.value.json();
              if (day.success) lists.push(day.dailyTrends || []);
            } catch (e) {
              console.error('Error parsing daily analytics response:', e);
            }
          }
        }
        trends = mergeDailyTrends(lists);
      }
      const active = trends.filter((d) => (d.revenue || 0) !== 0 || (d.settlement || 0) !== 0 || (d.profit || 0) !== 0);
      setChartLabel(active.length > 0 ? 'Reconciliation · latest available data' : 'No data');
      setReconciliationDailyTrends(trends);

      // 4b. Dono account total payout (balance card headline)
      if (bothRes.ok) {
        try {
          const b = await bothRes.json();
          if (b.success) {
            setTotalPaymentReceived(Number(b.total_received || 0));
            if (Array.isArray(b.by_platform)) setPlatformWallets(b.by_platform);
          }
        } catch (e) { console.error('Error parsing both-accounts payout:', e); }
      }

      // Platform wallets dono account ke total se aate hain (4b upar).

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
  }, [toast, last7]);

  useEffect(() => {
    setIsMounted(true);
    fetchAllData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const returnsRtoUnits =
    (reconciliationSummary?.orders.returnOrders || 0) +
    (reconciliationSummary?.orders.rtoOrders || 0);
  const sparkTail = reconciliationDailyTrends.slice(-7);
  const settlementSpark = sparkTail.map((d) => d.settlement || 0);
  const profitSpark = sparkTail.map((d) => d.profit || 0);
  const returnsSpark = sparkTail.map((d) => (d.returns || 0) + (d.rto || 0));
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
              spark={settlementSpark}
              sparkStroke="#ffffff"
              detail={`Received ${formatINR(totalPaymentReceived)} · all-time`}
              href="/finance?tab=expenses"
            />
          </CardIn>
          <CardIn delay={180} className="h-full">
            <SmallCard
              title="Net Profit"
              value={reconciliationSummary ? reconciliationSummary.finalPayoutNetProfit : (summary?.net_profit || 0)}
              icon={Target}
              description="Reconciliation · Last 7 Days"
              variant="white"
              loading={loading}
              isCurrency
              spark={profitSpark}
              sparkStroke="#10b981"
              detail={reconciliationBreakdown && reconciliationBreakdown.accounts.length > 0
                ? reconciliationBreakdown.accounts
                    .map((a) => `${a.label.replace('Rehanza ', '')} ${formatINR(a.summary?.finalPayoutNetProfit || 0)}`)
                    .join(' · ')
                : `${reconciliationSummary?.orders.totalOrders || 0} orders · Last 7 Days`}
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
              spark={returnsSpark}
              sparkStroke="#f43f5e"
              detail={`Returns ${reconciliationSummary?.orders.returnOrders || 0} · RTO ${reconciliationSummary?.orders.rtoOrders || 0}`}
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
              detail={taskProgress && taskProgress.total > 0
                ? `${taskProgress.completed} of ${taskProgress.total} tasks completed`
                : 'No tasks yet'}
              progress={taskProgress && taskProgress.total > 0
                ? (taskProgress.completed / taskProgress.total) * 100
                : undefined}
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

        {/* Quick Actions left, Recent Activities right (aligned) */}
        <CardIn delay={420} className="md:col-span-2 xl:col-span-4">
          <QuickActions
            onSync={() => fetchAllData()}
            syncing={loading}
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
            loading={loading}
            periodLabel={periodLabel}
            error={financialsError}
            onRetry={() => fetchAllData()}
          />
        </CardIn>
      </div>
    </div>
  );
}
