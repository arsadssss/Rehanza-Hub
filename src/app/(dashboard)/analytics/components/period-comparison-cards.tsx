'use client';

import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  TrendingUp,
  TrendingDown,
  Zap,
  ArrowUpRight,
  ArrowDownRight,
  DollarSign,
  ShoppingCart,
  Percent,
  Gauge
} from 'lucide-react';
import { formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PeriodComparison } from '@/lib/analytics/reports-engine';

interface PeriodComparisonCardsProps {
  comparison: PeriodComparison | null;
  loading: boolean;
}

export function PeriodComparisonCards({ comparison, loading }: PeriodComparisonCardsProps) {
  if (loading || !comparison) {
    return (
      <div className="crm-kpi-grid grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i} className="border-border bg-muted/50 p-5 rounded-2xl">
            <Skeleton className="h-4 w-24 bg-muted mb-2" />
            <Skeleton className="h-8 w-32 bg-muted mb-2" />
            <Skeleton className="h-4 w-20 bg-muted" />
          </Card>
        ))}
      </div>
    );
  }

  const { revenue, netProfit, orders, margin, profitVelocity, hasPriorData, priorLabel } = comparison;
  const isEmpty = orders.current === 0 && revenue.current === 0;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className="h-6 px-2.5 rounded-full border border-primary/30 bg-primary/10 font-bold text-[10px] uppercase tracking-wider text-primary"
          >
            PoP Variance
          </Badge>
          <h3 className="text-base font-semibold tracking-tight text-foreground">
            Performance
          </h3>
        </div>
        <span className="text-[11px] font-semibold text-muted-foreground">
          {hasPriorData ? `Compared to: ${priorLabel}` : 'Baseline period established'}
        </span>
      </div>

      <div className="crm-kpi-grid grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
        {/* 1. Revenue Growth */}
        <Card className="relative overflow-hidden p-5">
          <CardContent className="p-0 flex flex-col justify-between h-full space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                Gross Sales Growth
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                <DollarSign className="h-4 w-4" />
              </div>
            </div>

            <div>
              <div className="text-2xl font-black font-headline tracking-tight text-foreground">
                {isEmpty ? '—' : formatINR(revenue.current)}
              </div>
              <div className="flex items-center gap-2 mt-1">
                {hasPriorData && revenue.deltaPercent !== null ? (
                  <span
                    className={cn(
                      'inline-flex items-center gap-0.5 text-xs font-bold px-2.5 py-0.5 rounded-full',
                      revenue.deltaPercent >= 0
                      ? 'bg-emerald-500/15 text-emerald-600'
                      : 'bg-rose-500/15 text-rose-600'
                    )}
                  >
                    {revenue.deltaPercent >= 0 ? (
                      <ArrowUpRight className="h-3 w-3" />
                    ) : (
                      <ArrowDownRight className="h-3 w-3" />
                    )}
                    {Math.abs(revenue.deltaPercent)}%
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-muted-foreground">Current Sales Total</span>
                )}
                {hasPriorData && (
                  <span className="text-[11px] text-muted-foreground">vs {formatINR(revenue.prior)}</span>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 2. Profit Growth */}
        <Card className="relative overflow-hidden p-5">
          <CardContent className="p-0 flex flex-col justify-between h-full space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                Net Profit Growth
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
                <TrendingUp className="h-4 w-4" />
              </div>
            </div>

            <div>
              <div
                className={cn(
                  'text-2xl font-black font-headline tracking-tight',
                  netProfit.current >= 0 ? 'text-emerald-600' : 'text-rose-600'
                )}
              >
                {isEmpty ? '—' : formatINR(netProfit.current)}
              </div>
              <div className="flex items-center gap-2 mt-1">
                {hasPriorData && netProfit.deltaPercent !== null ? (
                  <span
                    className={cn(
                      'inline-flex items-center gap-0.5 text-xs font-bold px-2.5 py-0.5 rounded-full',
                      netProfit.deltaPercent >= 0
                      ? 'bg-emerald-500/15 text-emerald-600'
                      : 'bg-rose-500/15 text-rose-600'
                    )}
                  >
                    {netProfit.deltaPercent >= 0 ? (
                      <ArrowUpRight className="h-3 w-3" />
                    ) : (
                      <ArrowDownRight className="h-3 w-3" />
                    )}
                    {Math.abs(netProfit.deltaPercent)}%
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-muted-foreground">Final Realized Payout</span>
                )}
                {hasPriorData && (
                  <span className="text-[11px] text-muted-foreground">vs {formatINR(netProfit.prior)}</span>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 3. Margin Expansion */}
        <Card className="relative overflow-hidden p-5">
          <CardContent className="p-0 flex flex-col justify-between h-full space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                Net Margin Shift
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Percent className="h-4 w-4" />
              </div>
            </div>

            <div>
              <div className="text-2xl font-black font-headline tracking-tight text-foreground">
                {isEmpty ? '—' : `${margin.currentPercent}%`}
              </div>
              <div className="flex items-center gap-2 mt-1">
                {hasPriorData ? (
                  <span
                    className={cn(
                      'inline-flex items-center gap-0.5 text-xs font-bold px-2.5 py-0.5 rounded-full',
                      margin.expansionBps >= 0
                      ? 'bg-emerald-500/15 text-emerald-600'
                      : 'bg-rose-500/15 text-rose-600'
                    )}
                  >
                    {margin.expansionBps >= 0 ? '+' : ''}
                    {margin.expansionBps} bps
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-muted-foreground">Net Profit Margin</span>
                )}
                {hasPriorData && (
                  <span className="text-[11px] text-muted-foreground">
                    prior: {margin.priorPercent}%
                  </span>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 4. Profit Velocity */}
        <Card className="relative overflow-hidden p-5">
          <CardContent className="p-0 flex flex-col justify-between h-full space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                Profit Velocity
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-500/10 text-amber-600">
                <Gauge className="h-4 w-4" />
              </div>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'text-base sm:text-lg font-black font-headline uppercase tracking-tight',
                    profitVelocity === 'expanding'
                    ? 'text-emerald-600'
                    : profitVelocity === 'lagging'
                    ? 'text-amber-600'
                    : profitVelocity === 'contracting'
                    ? 'text-rose-600'
                    : 'text-foreground'
                  )}
                >
                  {isEmpty || !hasPriorData
                    ? 'No data'
                    : profitVelocity === 'expanding'
                    ? '⚡ Expanding'
                    : profitVelocity === 'lagging'
                    ? '⚠️ Lagging'
                    : profitVelocity === 'contracting'
                    ? '🔻 Contracting'
                    : 'Balanced'}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">
                {isEmpty
                  ? 'No transactions in this scope'
                  : !hasPriorData
                  ? 'No prior period to compare'
                  : profitVelocity === 'expanding'
                  ? 'Profits growing faster than order volume (scale efficiency)'
                  : profitVelocity === 'lagging'
                  ? 'Order volume growing faster than profits (margin dilution)'
                  : profitVelocity === 'contracting'
                  ? 'Negative profit growth relative to baseline'
                  : 'Stable unit economics trajectory'}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
