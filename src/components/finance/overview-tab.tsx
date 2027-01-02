'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import {
  ArrowDownCircle,
  ArrowRight,
  Receipt,
  Scale,
  Store,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { AnimatedINR } from '@/components/finance/animated-inr';
import { apiFetch } from '@/lib/apiFetch';
import {
  resolveActiveAccount,
  getStoredAccountId,
  ACTIVE_ACCOUNT_CHANGED_EVENT,
} from '@/lib/account';
import { formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';

/** All platforms always shown, matching the Payouts tab. */
const PLATFORMS = ['Amazon', 'Flipkart', 'Meesho', 'Myntra', 'Website'] as const;

type PlatformTotal = { platform: string; total: number; count: number };

type RecentPayout = {
  id: string;
  payout_date: string;
  platform: string;
  reference: string | null;
  amount: number;
};

type OverviewCard = {
  title: string;
  subtitle?: string;
  compactSubtitle?: string;
  value: number | null;
  icon: React.ElementType;
  tone: 'black' | 'orange' | 'white';
  href: string;
};

export function FinanceOverview() {
  const [totalReceived, setTotalReceived] = useState<number | null>(null);
  const [netCashFlow, setNetCashFlow] = useState<number | null>(null);
  const [totalExpenses, setTotalExpenses] = useState<number | null>(null);
  const [weeklySpend, setWeeklySpend] = useState<number | null>(null);
  const [byPlatform, setByPlatform] = useState<PlatformTotal[]>([]);
  const [recentPayouts, setRecentPayouts] = useState<RecentPayout[]>([]);
  const [loading, setLoading] = useState(true);
  const [recentLoading, setRecentLoading] = useState(true);
  const requestVersion = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [recentError, setRecentError] = useState<string | null>(null);
  const [accountName, setAccountName] = useState('Selected account');

  const fetchOverview = useCallback(async (accountId: string) => {
    const version = ++requestVersion.current;
    const current = () => version === requestVersion.current;
    setLoading(true);
    setRecentLoading(true);
    setError(null);
    setRecentError(null);
    const headers = { 'x-account-id': accountId };
    // Recent rows and other account summaries start immediately, rather
    // than waiting for selected-account totals before starting the next read.
    const recent = apiFetch('/api/payments?page=1&pageSize=5&platform=all', { headers })
      .then(async res => { if (!res.ok) throw new Error('Recent payouts could not be loaded'); return res.json(); })
      .then(data => { if (current()) setRecentPayouts(Array.isArray(data?.payouts) ? data.payouts : []); })
      .catch(() => { if (current()) { setRecentPayouts([]); setRecentError('Recent payouts could not be loaded.'); } })
      .finally(() => { if (current()) setRecentLoading(false); });
    const payments = apiFetch('/api/payments-summary', { headers });
    const finance = apiFetch('/api/finance-summary', { headers });
    const global = apiFetch('/api/accounts').then(res => res.json()).then(async accountsData => {
      if (!accountsData.success || !Array.isArray(accountsData.data) || accountsData.data.length === 0) return null;
      const summaries = await Promise.all(accountsData.data.filter((acc: any) => !acc.unmapped).map((acc: any) =>
        apiFetch('/api/payments-summary', { headers: { 'x-account-id': acc.id } })
          .then(async r => { if (!r.ok) throw new Error('summary failed'); return r.json(); }).catch(() => null)
      ));
      if (summaries.some((x) => !x || x.success === false)) return null;
      return summaries.reduce((sum, x) => sum + (Number(x?.total_received) || 0), 0);
    }).catch(() => null);
    try {
      const [paymentsRes, financeRes, globalTotal] = await Promise.all([payments, finance, global]);
      if (!paymentsRes.ok || !financeRes.ok) throw new Error('Failed to fetch finance overview');
      const [paymentsData, financeData] = await Promise.all([paymentsRes.json(), financeRes.json()]);
      if (!current()) return;
      const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
      const selectedReceived = round2(Number(paymentsData.total_received) || 0);
      setTotalReceived(selectedReceived);
      setByPlatform(Array.isArray(paymentsData.by_platform) ? paymentsData.by_platform : []);
      const expensesTotal = round2(Number(financeData.total_expenses) || 0);
      setNetCashFlow(globalTotal === null ? null : round2(round2(globalTotal) - expensesTotal));
      setTotalExpenses(expensesTotal);
      setWeeklySpend(financeData.weekly_spend === undefined || financeData.weekly_spend === null
        ? null : Number(financeData.weekly_spend) || 0);
    } catch (err: any) {
      if (current()) setError(err?.message || 'Failed to fetch finance overview');
    } finally {
      if (current()) setLoading(false);
    }
    await recent;
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      const acc = await resolveActiveAccount();
      if (acc?.name) setAccountName(acc.name === 'Rehanza' ? 'Rehanza Shop' : acc.name);
      const accountId = acc?.id || getStoredAccountId();
      if (!cancelled && accountId) {
        fetchOverview(accountId);
      } else if (!cancelled) {
        setLoading(false);
        setRecentLoading(false);
        setError('Account not selected');
      }
    }
    init();

    const handleAccountChange = (e: any) => {
      const freshId = e?.detail?.id || getStoredAccountId();
      if (e?.detail?.name) setAccountName(e.detail.name === 'Rehanza' ? 'Rehanza Shop' : e.detail.name);
      if (freshId) fetchOverview(freshId);
    };
    window.addEventListener(ACTIVE_ACCOUNT_CHANGED_EVENT, handleAccountChange);
    return () => {
      cancelled = true;
      requestVersion.current++;
      window.removeEventListener(ACTIVE_ACCOUNT_CHANGED_EVENT, handleAccountChange);
    };
  }, [fetchOverview]);

  const cards: OverviewCard[] = [
    {
      title: 'Total Payment Received',
      subtitle: `${accountName} · all time`,
      compactSubtitle: `${accountName} · all time`,
      value: totalReceived,
      icon: Wallet,
      tone: 'black',
      href: '/finance?tab=payouts',
    },
    {
      title: 'Net Cash Flow',
      subtitle: 'Received from both accounts − total expenses',
      compactSubtitle: 'Both accounts − expenses',
      value: netCashFlow,
      icon: TrendingUp,
      tone: 'orange',
      href: '/finance?tab=expenses',
    },
    {
      title: 'Total Expenses',
      subtitle: 'All business expenses · all time',
      compactSubtitle: 'All business · all time',
      value: totalExpenses,
      icon: ArrowDownCircle,
      tone: 'white',
      href: '/finance?tab=expenses',
    },
  ];

  const platformRows = useMemo(() => {
    const rows = PLATFORMS.map((platform) => {
      const row = byPlatform.find(
        (p) => p.platform?.toLowerCase() === platform.toLowerCase()
      );
      return {
        platform: platform as string,
        total: Number(row?.total) || 0,
        count: Number(row?.count) || 0,
      };
    });
    const other = byPlatform.filter(
      (p) => !PLATFORMS.some((platform) => platform.toLowerCase() === p.platform?.toLowerCase())
    );
    if (other.length > 0) {
      rows.push({
        platform: 'Other',
        total: other.reduce((sum, p) => sum + (Number(p.total) || 0), 0),
        count: other.reduce((sum, p) => sum + (Number(p.count) || 0), 0),
      });
    }
    return rows;
  }, [byPlatform]);
  const payoutCount = platformRows.reduce((sum, r) => sum + r.count, 0);
  const platformBase = totalReceived && totalReceived > 0 ? totalReceived : 0;

  const quickLinks = [
    {
      title: 'Payouts',
      description:
        payoutCount > 0
          ? `${payoutCount} payout${payoutCount === 1 ? '' : 's'} recorded · ${accountName}`
          : 'Platform settlements received',
      icon: Wallet,
      href: '/finance?tab=payouts',
    },
    {
      title: 'Expenses',
      description:
        weeklySpend !== null
          ? `This week (all expenses): ${formatINR(weeklySpend)}`
          : 'Track business expenses',
      icon: Receipt,
      href: '/finance?tab=expenses',
    },
    {
      title: 'Reconciliation',
      description: 'Payouts vs expected settlement',
      icon: Scale,
      href: '/finance?tab=reconciliation',
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0">
      {error && <p className="text-sm text-destructive">{error}</p>}

      {/* Headline cards */}
      <div className="grid min-w-0 grid-cols-3 gap-1.5 sm:gap-4 lg:gap-6">
        {cards.map((card) => (
          <Link key={card.title} href={card.href} className="block min-w-0 focus:outline-none">
            <Card
              className={cn(
                'h-full min-w-0 overflow-hidden rounded-2xl sm:rounded-[1.5rem] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_16px_40px_rgba(16,16,16,0.12)]',
                card.tone === 'black' && 'finexy-card-black',
                card.tone === 'orange' && 'finexy-card-orange'
              )}
            >
              {loading ? (
                <div className="min-h-[104px] p-2.5 sm:min-h-0 sm:p-6 flex items-center justify-center sm:justify-between">
                  <Skeleton className={cn("h-10 w-40 max-w-full", card.tone === 'white' ? "bg-muted" : "bg-white/20")} />
                </div>
              ) : (
                <div className="relative min-h-[104px] p-2 sm:min-h-0 sm:p-4 lg:p-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-1 sm:gap-2 lg:gap-3">
                  <div className="min-w-0 flex flex-col">
                    <h3 className={cn("order-1 min-h-[2.25em] pr-5 text-[9px] leading-[1.12] font-black uppercase tracking-normal sm:min-h-0 sm:pr-0 sm:text-[11px] sm:tracking-[0.14em]", card.tone === 'white' ? "text-muted-foreground" : "finexy-sub")}>
                      {card.title}
                    </h3>
                    {card.subtitle && (
                      <p title={card.subtitle} className={cn("order-3 mt-1.5 text-[9px] leading-tight font-medium break-words sm:order-2 sm:mt-0.5 sm:text-[11px] sm:font-semibold", card.tone === 'white' ? "text-muted-foreground" : "finexy-sub")}><span className="sm:hidden">{card.compactSubtitle ?? card.subtitle}</span><span className="hidden sm:inline">{card.subtitle}</span></p>
                    )}
                    {card.value === null ? (
                      <p className={cn("order-2 text-[clamp(11px,4.1vw,18px)] leading-tight font-black font-headline tracking-tight tabular-nums mt-1 sm:order-3 sm:mt-2 sm:text-2xl lg:text-4xl", card.tone === 'white' ? "text-foreground" : "!text-white")}>
                        —
                      </p>
                    ) : (
                      <AnimatedINR
                        value={card.value}
                        className={cn(
                          "order-2 block text-[clamp(11px,4.1vw,18px)] leading-tight font-black font-headline tracking-tight tabular-nums mt-1 break-words sm:order-3 sm:mt-2 sm:text-2xl lg:text-4xl",
                          card.tone === 'white' ? "text-foreground" : "!text-white"
                        )}
                      />
                    )}
                  </div>
                  <div className={cn("absolute right-2 top-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-full sm:static sm:h-9 sm:w-9 lg:h-10 lg:w-10", card.tone === 'white' ? "bg-primary/10 text-primary" : "bg-white/15 text-white")}>
                      <card.icon className="h-3 w-3 sm:h-5 sm:w-5" />
                    </div>
                </div>
              )}
            </Card>
          </Link>
        ))}
      </div>

      {/* Platform breakdown + recent payouts (existing APIs only) */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 sm:gap-6">
        <Card className="lg:col-span-3 overflow-hidden min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 sm:px-6 pt-5 sm:pt-6">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Store className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-black text-foreground leading-tight">
                  Platform Breakdown
                </h3>
                <p className="text-xs font-semibold text-muted-foreground">
                  {accountName} · payouts received by platform · all time
                </p>
              </div>
            </div>
            <Link
              href="/finance?tab=payouts"
              className="inline-flex items-center gap-1 text-xs font-black text-[#087346] hover:underline shrink-0"
            >
              View payouts <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="crm-kpi-grid grid grid-cols-2 gap-2 sm:gap-4 p-3 sm:p-6">
            {loading
              ? PLATFORMS.map((platform) => (
                  <Skeleton key={platform} className="h-28 w-full rounded-[1.25rem]" />
                ))
              : platformRows.map((row) => {
                  const share =
                    platformBase > 0
                      ? Math.min(100, Math.max(0, (row.total / platformBase) * 100))
                      : 0;
                  return (
                    <Link
                      key={row.platform}
                      href="/finance?tab=payouts"
                      className="block min-w-0 rounded-[1.25rem] border border-border bg-muted/40 p-2.5 sm:p-4 transition-all duration-300 hover:-translate-y-0.5 hover:bg-muted/70 focus:outline-none"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1 sm:gap-2">
                        <span className="min-w-0 text-[10px] sm:text-[11px] font-black uppercase tracking-normal sm:tracking-[0.14em] text-muted-foreground">
                          {row.platform}
                        </span>
                        <span className="rounded-full bg-card border border-border px-2 py-0.5 text-[10px] font-bold text-muted-foreground shrink-0">
                          {row.count} payout{row.count === 1 ? '' : 's'}
                        </span>
                      </div>
                      <AnimatedINR
                        value={row.total}
                        className="block text-2xl font-black font-headline tracking-tight text-foreground mt-2 break-words"
                      />
                      <div className="mt-3 h-1.5 rounded-full bg-border/70 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#087346] animate-progress-grow"
                          style={{ width: `${share}%` }}
                        />
                      </div>
                      <p className="text-[11px] font-semibold text-muted-foreground mt-1.5">
                        {platformBase > 0
                          ? `${share.toFixed(share >= 10 || share === 0 ? 0 : 1)}% of total received`
                          : 'No payouts yet'}
                      </p>
                    </Link>
                  );
                })}
          </div>
        </Card>

        <Card className="lg:col-span-2 overflow-hidden min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 sm:px-6 pt-5 sm:pt-6">
            <div className="min-w-0">
              <h3 className="text-base font-black text-foreground leading-tight">
                Recent Payouts
              </h3>
              <p className="text-xs font-semibold text-muted-foreground">
                {accountName} · latest settlements, newest first
              </p>
            </div>
            <Link
              href="/finance?tab=payouts"
              className="inline-flex items-center gap-1 text-xs font-black text-[#087346] hover:underline shrink-0"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="px-5 sm:px-6 py-4">
            {recentLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-11 w-full rounded-[1rem]" />
                ))}
              </div>
            ) : recentError ? (
              <p className="py-8 text-center text-sm font-semibold text-destructive">{recentError}</p>
            ) : recentPayouts.length > 0 ? (
              <ul className="divide-y divide-border">
                {recentPayouts.map((payout) => (
                  <li
                    key={payout.id}
                    className="flex items-center justify-between gap-3 py-3 min-w-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-black text-foreground truncate">
                        {payout.platform}
                        <span className="ml-2 text-xs font-semibold text-muted-foreground">
                          {format(new Date(payout.payout_date), 'dd MMM yyyy')}
                        </span>
                      </p>
                      <p className="text-[11px] font-mono text-muted-foreground truncate">
                        {payout.reference || 'No reference'}
                      </p>
                    </div>
                    <span className="text-sm font-black text-emerald-600 whitespace-nowrap shrink-0">
                      {formatINR(Number(payout.amount) || 0)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="py-8 text-center">
                <Wallet className="mx-auto h-6 w-6 text-muted-foreground/60 mb-2" />
                <p className="text-sm font-semibold text-foreground">
                  No payout records yet.
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  When a settlement arrives, add it from the Payouts tab.
                </p>
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Quick links to the other finance tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
        {quickLinks.map((link) => (
          <Link key={link.title} href={link.href} className="block min-w-0 focus:outline-none">
            <Card className="h-full overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_16px_40px_rgba(16,16,16,0.12)]">
              <div className="p-5 sm:p-6 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <link.icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-black text-foreground leading-tight truncate">
                      {link.title}
                    </p>
                    <p className="text-xs font-semibold text-muted-foreground truncate">
                      {link.description}
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-[#087346]" />
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
