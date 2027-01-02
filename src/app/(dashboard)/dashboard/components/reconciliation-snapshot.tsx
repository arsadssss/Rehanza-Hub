'use client';

import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINRWithDecimals } from '@/lib/format';
import { cn } from '@/lib/utils';
import { DashboardNumber } from './dashboard-motion';
import {
  Undo2,
  CheckCircle2,
  AlertTriangle,
  Wallet,
  ArrowUpRight,
  Truck,
  RefreshCw,
  HelpCircle,
} from 'lucide-react';
import Link from 'next/link';
import { FinancialSummary } from '@/lib/reconciliation/types';

export interface ReconciliationBreakdownRow {
  label: string;
  summary: FinancialSummary | null;
  /** Drilldown scope (QA-06): set on account rows / platform rows. */
  accountId?: string;
  platform?: string;
}

export interface ReconciliationBreakdown {
  accounts: ReconciliationBreakdownRow[];
  platforms: ReconciliationBreakdownRow[];
}

interface ReconciliationSnapshotProps {
  summary: FinancialSummary | null;
  loading: boolean;
  periodLabel: string;
  error?: string | null;
  onRetry?: () => void;
  /** Reference bottom-left progress-card layout (dashboard grid). */
  compact?: boolean;
  /** Account-wise + platform-wise split of the combined summary. */
  breakdown?: ReconciliationBreakdown | null;
  /** Drilldown base href carrying account/platform/date scope (QA-06). */
  scopeHref?: string;
}

/** One breakdown row: label + orders + settlement + net profit (0 when no data). */
function BreakdownCells({
  label,
  rowSummary,
  strong = false,
  href,
}: {
  label: string;
  rowSummary: FinancialSummary | null;
  strong?: boolean;
  href?: string;
}) {
  const profit = rowSummary?.finalPayoutNetProfit || 0;
  const cell = cn(
    'whitespace-nowrap text-right text-[11px] tabular-nums sm:text-xs',
    strong ? 'font-black text-foreground' : 'font-semibold text-foreground'
  );
  return (
    <>
      <p className={cn('min-w-0 truncate text-[11px] sm:text-xs', strong ? 'font-black text-foreground' : 'font-semibold text-muted-foreground')}>
        {href ? (
          <Link href={href} className="text-primary hover:underline" title={`Open ${label} in Reconciliation`}>
            {label}
          </Link>
        ) : label}
      </p>
      <p className={cell}>{rowSummary ? rowSummary.orders.totalOrders : '—'}</p>
      <p className={cell}>{rowSummary ? formatINRWithDecimals(rowSummary.settlementAmount) : '—'}</p>
      <p className={cn(cell, profit < 0 ? 'text-rose-600' : 'text-emerald-600')}>
        {rowSummary ? formatINRWithDecimals(profit) : '—'}
      </p>
    </>
  );
}

export function ReconciliationSnapshot({
  summary,
  loading,
  periodLabel,
  error,
  onRetry,
  compact = false,
  breakdown = null,
  scopeHref = '/finance?tab=reconciliation',
}: ReconciliationSnapshotProps) {
  // 1. Loading State -> Skeletons
  if (loading && compact) {
    return (
      <Card className="p-6 space-y-4">
        <Skeleton className="h-5 w-40 bg-muted" />
        <Skeleton className="h-2.5 w-full rounded-full bg-muted" />
        <Skeleton className="h-4 w-56 bg-muted/60" />
        <div className="grid grid-cols-3 gap-3 pt-1">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-2xl bg-muted/60" />
          ))}
        </div>
      </Card>
    );
  }
  if (loading) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Skeleton className="h-6 w-20 rounded-md bg-muted" />
            <Skeleton className="h-6 w-48 bg-muted" />
          </div>
          <Skeleton className="h-4 w-36 bg-muted/60" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <Card
              key={i}
              className="relative overflow-hidden p-6 space-y-4"
            >
              <div className="flex justify-between items-center">
                <Skeleton className="h-5 w-28 bg-muted" />
                <Skeleton className="h-6 w-16 rounded-full bg-muted" />
              </div>
              <Skeleton className="h-10 w-36 bg-muted" />
              <div className="grid grid-cols-2 gap-3 pt-2">
                <Skeleton className="h-12 w-full rounded-xl bg-muted/60" />
                <Skeleton className="h-12 w-full rounded-xl bg-muted/60" />
              </div>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  // 2. Error or Missing Data State (when not loading) -> Polished Error Card, NEVER infinite skeleton
  if ((error || !summary) && compact) {
    return (
      <Card className="p-6 text-center">
        <div className="flex flex-col items-center justify-center space-y-2.5">
          <div className="rounded-2xl bg-rose-500/10 p-3 text-rose-500">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h3 className="font-headline text-base font-black text-foreground">Reconciliation</h3>
          <p className="text-xs text-muted-foreground">
            {error || `Unable to load reconciliation snapshot for ${periodLabel}.`}
          </p>
          {onRetry && (
            <Button onClick={onRetry} variant="outline" size="sm" className="mt-1 text-xs font-bold">
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Retry Loading
            </Button>
          )}
        </div>
      </Card>
    );
  }
  if (error || !summary) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="h-6 px-2 rounded-md border border-rose-500/30 bg-rose-500/10 font-bold text-[10px] uppercase tracking-wider text-rose-700"
            >
              Snapshot
            </Badge>
            <h2 className="font-headline text-lg font-black tracking-tight text-foreground">
              Reconciliation Snapshot
            </h2>
          </div>
          <span className="text-xs font-semibold text-muted-foreground">{periodLabel}</span>
        </div>

        <Card className="relative overflow-hidden p-8 text-center">
          <div className="flex flex-col items-center justify-center space-y-3 max-w-md mx-auto">
            <div className="p-3 bg-rose-500/10 rounded-2xl text-rose-400">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h3 className="font-headline text-base font-black text-foreground">
              Reconciliation Data Unavailable
            </h3>
            <p className="text-xs text-foreground leading-relaxed">
              {error || `Unable to load reconciliation snapshot for ${periodLabel}. Please verify your uploads or retry.`}
            </p>
            {onRetry && (
              <Button
                onClick={onRetry}
                variant="outline"
                size="sm"
                className="mt-2 text-xs font-bold"
              >
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                Retry Loading
              </Button>
            )}
          </div>
        </Card>
      </div>
    );
  }

  // 3. Empty Data State (0 total orders)
  if (summary.orders.totalOrders === 0 && compact) {
    return (
      <Card className="p-6 text-center">
        <h3 className="font-headline text-base font-black text-foreground">Reconciliation</h3>
        <p className="mt-2 text-sm font-bold text-foreground">
          No reconciliation data recorded for {periodLabel}.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Upload Orders and Payments CSV files in Reconciliation Center to populate.
        </p>
      </Card>
    );
  }
  if (summary.orders.totalOrders === 0) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="h-6 px-2 rounded-md border border-primary/30 bg-primary/10 font-bold text-[10px] uppercase tracking-wider text-primary"
            >
              Snapshot
            </Badge>
            <h2 className="font-headline text-lg font-black tracking-tight text-foreground">
              Reconciliation
            </h2>
          </div>
          <span className="text-xs font-semibold text-muted-foreground">{periodLabel}</span>
        </div>

        <Card className="p-8 text-center">
          <p className="text-sm font-bold text-foreground">
            No reconciliation data recorded for {periodLabel}.
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Upload Orders and Payments CSV files in Reconciliation Center to populate.
          </p>
        </Card>
      </div>
    );
  }

  const { orders } = summary;
  const totalOrders = orders.totalOrders || 1;

  // Combined Return + RTO calculations
  const totalReturnAndRto = (orders.returnOrders || 0) + (orders.rtoOrders || 0);
  const combinedReturnRtoRate =
    Math.round(((totalReturnAndRto / totalOrders) * 100 + Number.EPSILON) * 10) / 10;

  // Net orders percentage
  const netOrdersRate =
    Math.round((((orders.netOrders || 0) / totalOrders) * 100 + Number.EPSILON) * 10) / 10;

  // Profit calculations
  const netProfit = summary.finalPayoutNetProfit;
  const isLoss = netProfit < 0;


  // Compact reference layout: settlement progress bar + metric rows
  if (compact) {
    const settlementPct = summary.totalSalesInvoice > 0
      ? (summary.settlementAmount / summary.totalSalesInvoice) * 100
      : null;
    const settlementBarPct = settlementPct === null ? 0 : Math.min(100, Math.max(0, settlementPct));
    return (
      <Card className="relative h-full overflow-hidden p-6 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_16px_40px_rgba(16,16,16,0.10)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-headline text-base font-black tracking-tight text-foreground">
              Settlement Ratio
            </h3>
            <p className="mt-0.5 text-xs font-medium text-muted-foreground">
              Reconciliation · {periodLabel}
            </p>
          </div>
          <Link
            href={`${scopeHref}#settlement-profit`}
            className="flex shrink-0 items-center gap-1 text-[11px] font-black text-primary transition-colors hover:opacity-80"
          >
            Recon Center <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-5 h-2.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="animate-progress-grow dashboard-progress-motion h-full rounded-full bg-gradient-to-r from-[#147b4f] to-[#076741]"
            style={{ width: `${settlementBarPct}%` }}
          />
        </div>
        <div className="mt-2.5 flex items-center justify-between text-xs">
          <span className="font-black text-foreground">
            <DashboardNumber value={formatINRWithDecimals(summary.settlementAmount)} />{' '}
            <span className="font-semibold text-muted-foreground">settled</span>
          </span>
          <span className="font-semibold text-muted-foreground">
            {settlementPct === null ? '—' : `${settlementPct.toFixed(1)}%`} of gross invoice (incl. returns/RTO) {formatINRWithDecimals(summary.totalSalesInvoice)}
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 min-[520px]:grid-cols-3">
          <Link href={`${scopeHref}#returns-rto`} className="rounded-2xl bg-muted/40 p-3 transition-all hover:-translate-y-0.5 hover:bg-amber-500/10">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Imported Returns & RTO</p>
            <p className="mt-1 text-lg font-black leading-none text-amber-700"><DashboardNumber value={`${combinedReturnRtoRate}%`} /></p>
            <p className="mt-1 text-[11px] font-semibold text-muted-foreground">{totalReturnAndRto} units</p>
          </Link>
          <Link href={`${scopeHref}#order-performance`} className="rounded-2xl bg-muted/40 p-3 transition-all hover:-translate-y-0.5 hover:bg-emerald-500/10">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Delivered</p>
            <p className="mt-1 text-lg font-black leading-none text-foreground"><DashboardNumber value={String(orders.deliveredOrders)} /></p>
            <p className="mt-1 text-[11px] font-semibold text-emerald-600">{orders.deliveredRate}% of {orders.totalOrders}</p>
          </Link>
          <Link href={`${scopeHref}#settlement-profit`} className={cn('rounded-2xl p-3 transition-all hover:-translate-y-0.5', isLoss ? 'bg-rose-500/10' : 'bg-emerald-500/10')}>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{isLoss ? 'Net Loss' : 'Net Profit'}</p>
            <p className={cn('mt-1 truncate text-lg font-black leading-none', isLoss ? 'text-rose-600' : 'text-emerald-600')}>
              <DashboardNumber value={formatINRWithDecimals(netProfit)} />
            </p>
            <p className="mt-1 text-[11px] font-semibold text-muted-foreground">Net {orders.netOrders} orders</p>
          </Link>
        </div>

        {breakdown && (breakdown.accounts.length > 0 || breakdown.platforms.length > 0) && (
          <div className="mt-5 rounded-2xl bg-muted/40 p-3 sm:p-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-baseline gap-x-3 gap-y-1.5 sm:gap-x-5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Combined · Both Accounts
              </p>
              <p className="text-right text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Orders</p>
              <p className="text-right text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Settlement</p>
              <p className="text-right text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Net Profit</p>

              <BreakdownCells label="Total" rowSummary={summary} strong />

              {breakdown.accounts.length > 0 && (
                <p className="col-span-4 mt-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Account-wise
                </p>
              )}
              {breakdown.accounts.map((row) => (
                <BreakdownCells
                  key={`account-${row.label}`}
                  label={row.label}
                  rowSummary={row.summary}
                  href={row.accountId ? scopeHref.replace('account=all', `account=${encodeURIComponent(row.accountId)}`) : undefined}
                />
              ))}

              {breakdown.platforms.length > 0 && (
                <p className="col-span-4 mt-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Platform-wise
                </p>
              )}
              {breakdown.platforms.map((row) => (
                <BreakdownCells
                  key={`platform-${row.label}`}
                  label={row.label}
                  rowSummary={row.summary}
                  href={row.platform ? scopeHref.replace('platform=all', `platform=${encodeURIComponent(row.platform)}`) : undefined}
                />
              ))}
            </div>
          </div>
        )}
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className="h-6 px-2 rounded-md border border-primary/30 bg-primary/10 font-bold text-[10px] uppercase tracking-wider text-primary"
          >
            Snapshot
          </Badge>
          <h2 className="font-headline text-lg font-black tracking-tight text-foreground">
            Reconciliation
          </h2>
        </div>
        <span className="text-xs font-semibold text-muted-foreground">
          Source of Truth • {periodLabel}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* CARD 1: RETURNS & RTO */}
        <Link href={`${scopeHref}#returns-rto`} className="block focus:outline-none">
          <Card className="relative overflow-hidden p-6 transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 cursor-pointer group">
            <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity">
              <Undo2 className="h-24 w-24 text-amber-400" />
            </div>

            <div className="relative z-10 space-y-4">
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-700/80">
                    Returns & RTO
                  </p>
                  <p className="text-xs text-muted-foreground font-medium">{periodLabel}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className="px-2.5 py-0.5 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-700 font-bold text-[10px]"
                  >
                    {totalReturnAndRto} Units
                  </Badge>
                  <div className="text-amber-400 group-hover:text-amber-700 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all">
                    <ArrowUpRight className="h-4 w-4" />
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-4xl font-black font-headline tracking-tighter text-amber-700">
                    {combinedReturnRtoRate}%
                  </span>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Total Return + RTO
                  </span>
                </div>
                <div className="w-full bg-muted/50 h-2 rounded-full mt-2 overflow-hidden flex">
                  <div
                    style={{ width: `${Math.min(orders.returnRate, 100)}%` }}
                    className="bg-amber-400 h-full"
                    title={`Customer Return: ${orders.returnRate}%`}
                  />
                  <div
                    style={{ width: `${Math.min(orders.rtoRate, 100)}%` }}
                    className="bg-rose-500 h-full"
                    title={`RTO: ${orders.rtoRate}%`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="p-3 rounded-2xl bg-muted/50 border border-border">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Customer Return
                  </p>
                  <p className="text-lg font-black text-white mt-0.5">{orders.returnRate}%</p>
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    {orders.returnOrders} units
                  </p>
                </div>

                <div className="p-3 rounded-2xl bg-muted/50 border border-border">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    RTO (Undelivered)
                  </p>
                  <p className="text-lg font-black text-rose-700 mt-0.5">{orders.rtoRate}%</p>
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    {orders.rtoOrders} units
                  </p>
                </div>
              </div>
            </div>
          </Card>
        </Link>

        {/* CARD 2: ORDER PERFORMANCE */}
        <Link href={`${scopeHref}#order-performance`} className="block focus:outline-none">
          <Card className="relative overflow-hidden p-6 transition-all duration-300 hover:-translate-y-1 hover:border-indigo-400/50 hover:shadow-[0_20px_60px_rgba(99,102,241,0.2)] cursor-pointer group">
            <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity">
              <Truck className="h-24 w-24 text-primary" />
            </div>

            <div className="relative z-10 space-y-4">
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary/80">
                    Order Performance
                  </p>
                  <p className="text-xs text-muted-foreground font-medium">{periodLabel}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className="px-2.5 py-0.5 rounded-full border border-primary/30 bg-primary/10 text-primary font-bold text-[10px]"
                  >
                    Vol: {orders.totalOrders}
                  </Badge>
                  <div className="text-primary group-hover:text-primary group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all">
                    <ArrowUpRight className="h-4 w-4" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="p-3 rounded-2xl bg-muted/50 border border-border text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                    Delivered
                  </p>
                  <p className="text-xl font-black text-white mt-1">{orders.deliveredOrders}</p>
                  <p className="text-[11px] font-bold text-emerald-400 mt-0.5">
                    {orders.deliveredRate}%
                  </p>
                </div>

                <div className="p-3 rounded-2xl bg-muted/50 border border-border text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
                    Net Orders
                  </p>
                  <p className="text-xl font-black text-white mt-1">{orders.netOrders}</p>
                  <p className="text-[11px] font-bold text-primary mt-0.5">{netOrdersRate}%</p>
                </div>

                <div className="p-3 rounded-2xl bg-muted/50 border border-border text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
                    Cancelled
                  </p>
                  <p className="text-xl font-black text-white mt-1">{orders.cancelOrders}</p>
                  <p className="text-[11px] font-bold text-rose-400 mt-0.5">{orders.cancelRate}%</p>
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-muted/50 border border-border flex items-center justify-between text-[11px] text-foreground font-medium">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Net Realized Orders:</span>
                </span>
                <span className="font-bold text-white">
                  {orders.netOrders} of {orders.totalOrders} units
                </span>
              </div>
            </div>
          </Card>
        </Link>

        {/* CARD 3: SETTLEMENT & PROFIT */}
        <Link href={`${scopeHref}#settlement-profit`} className="block focus:outline-none">
          <Card className="relative overflow-hidden p-6 transition-all duration-300 hover:-translate-y-1 hover:border-emerald-400/50 hover:shadow-[0_20px_60px_rgba(16,185,129,0.2)] cursor-pointer group">
            <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity">
              <Wallet className="h-24 w-24 text-emerald-400" />
            </div>

            <div className="relative z-10 space-y-4">
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-300/80">
                    Settlement & Profit
                  </p>
                  <p className="text-xs text-muted-foreground font-medium">{periodLabel}</p>
                </div>
                <div className="text-xs text-emerald-400 font-bold flex items-center gap-1 group-hover:text-emerald-300 transition-colors">
                  <span>Recon Center</span>
                  <ArrowUpRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-2xl bg-muted/50 border border-border">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Bank Settlement
                  </p>
                  <p className="text-lg font-black text-white mt-1">
                    {formatINRWithDecimals(summary.settlementAmount)}
                  </p>
                  <p className="text-[10px] font-semibold text-muted-foreground mt-0.5">Realized Cash</p>
                </div>

                <div
                  className={cn(
                    'p-3 rounded-2xl border',
                    isLoss
                      ? 'bg-rose-500/10 border-rose-500/20'
                      : 'bg-emerald-500/10 border-emerald-500/20'
                  )}
                >
                  <p
                    className={cn(
                      'text-[10px] font-bold uppercase tracking-wider',
                      isLoss ? 'text-rose-700' : 'text-emerald-300'
                    )}
                  >
                    {isLoss ? 'Net Loss' : 'Net Profit'}
                  </p>
                  <p
                    className={cn(
                      'text-lg font-black mt-1',
                      isLoss ? 'text-rose-400' : 'text-emerald-400'
                    )}
                  >
                    {formatINRWithDecimals(netProfit)}
                  </p>
                  <p className="text-[10px] font-semibold text-muted-foreground mt-0.5">
                    Reconciliation Check
                  </p>
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-muted/50 border border-border flex items-center justify-between text-[11px]">
                <span className="text-muted-foreground font-medium">Gross Invoice Volume:</span>
                <span className="font-bold text-white">
                  {formatINRWithDecimals(summary.totalSalesInvoice)}
                </span>
              </div>
            </div>
          </Card>
        </Link>
      </div>
    </div>
  );
}
