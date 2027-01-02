'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { ShieldAlert, Droplets, CheckCircle2, AlertTriangle } from 'lucide-react';
import { formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ProfitLeakageBreakdown } from '@/lib/analytics/reports-engine';

interface ProfitLeakageCardProps {
  leakage: ProfitLeakageBreakdown | null;
  loading: boolean;
}

export function ProfitLeakageCard({ leakage, loading }: ProfitLeakageCardProps) {
  if (loading || !leakage) {
    return (
      <Card className="p-5 sm:p-6">
        <Skeleton className="h-6 w-36 bg-muted mb-3" />
        <Skeleton className="h-12 w-full bg-muted rounded-2xl mb-4" />
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-8 w-full bg-muted rounded-2xl" />
          ))}
        </div>
      </Card>
    );
  }

  const {
    grossInvoiceSales,
    netRealizedProfit,
    netRetentionRate,
    cogs,
    packaging,
    logisticsTotal,
    returnShipping,
    marketplaceFees,
    adSpend,
    totalLeakage,
    totalLeakagePercentage,
  } = leakage;

  const isEmpty = !grossInvoiceSales;
  const isHealthyRetention = !isEmpty && netRetentionRate >= 20;
  const isModerateRetention = !isEmpty && netRetentionRate >= 10 && netRetentionRate < 20;

  const leakageCategories = [
    { label: 'Product Cost (COGS)', amount: cogs.amount, percent: cogs.percentage, color: 'bg-amber-500' },
    { label: 'Total Logistics (Freight)', amount: logisticsTotal.amount, percent: logisticsTotal.percentage, color: 'bg-rose-500' },
    { label: 'Platform Fees & Comm.', amount: marketplaceFees.amount, percent: marketplaceFees.percentage, color: 'bg-foreground' },
    { label: 'Packaging Materials', amount: packaging.amount, percent: packaging.percentage, color: 'bg-primary' },
    { label: 'Campaign Ad Spend', amount: adSpend.amount, percent: adSpend.percentage, color: 'bg-zinc-400' },
  ];

  return (
    <Card className="p-5 sm:p-6 flex flex-col justify-between">
      <div>
        <CardHeader className="p-0 pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="h-6 px-2.5 rounded-full border border-rose-500/30 bg-rose-500/10 font-bold text-[10px] uppercase tracking-wider text-rose-600"
              >
                Leakage Audit
              </Badge>
              <CardTitle className="text-base font-semibold tracking-tight text-foreground">
                Profit Leakage
              </CardTitle>
            </div>
            <div className="flex items-center gap-1.5">
              <Droplets className="h-4 w-4 text-rose-600" />
            </div>
          </div>
        </CardHeader>

        {/* Primary Retention Hero Card */}
        <div className="p-4 rounded-2xl bg-muted/50 border border-border mb-4 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block mb-0.5">
              Net Profit Retention Rate
            </span>
            <div className="flex items-baseline gap-2">
              <span
                className={cn(
                  'text-3xl font-black font-headline tracking-tight',
                  isHealthyRetention
                  ? 'text-emerald-600 drop-'
                  : isModerateRetention
                  ? 'text-amber-600'
                  : 'text-rose-600'
                )}
              >
                {isEmpty ? '—' : `${netRetentionRate}%`}
              </span>
              <span className="text-xs text-muted-foreground font-medium">
                {isEmpty ? '(No data in this scope)' : `(${formatINR(netRealizedProfit)} net from ${formatINR(grossInvoiceSales)})`}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border flex items-center gap-1',
              isHealthyRetention
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600'
              : isModerateRetention
              ? 'bg-amber-500/15 border-amber-500/30 text-amber-600'
              : 'bg-rose-500/15 border-rose-500/30 text-rose-600'
            )}
          >
            {isHealthyRetention ? (
              <CheckCircle2 className="h-3 w-3" />
            ) : (
              <AlertTriangle className="h-3 w-3" />
            )}
            <span>
              {isEmpty
                ? 'No data'
                : isHealthyRetention
                ? 'Strong Retention'
                : isModerateRetention
                ? 'Moderate Margin Drag'
                : 'Severe Leakage'}
            </span>
          </div>
        </div>

        {/* Breakdown bars */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
            <span>Deduction Component</span>
            <span>Share of Gross Sales</span>
          </div>

          {leakageCategories.map((cat, i) => (
            <div key={i} className="space-y-1">
              <div className="flex justify-between items-center text-xs">
                <span className="font-semibold text-foreground">{cat.label}</span>
                <span className="font-mono font-bold text-foreground">
                  {formatINR(cat.amount)} ({cat.percent}%)
                </span>
              </div>
              <div className="h-1.5 w-full bg-muted/50 rounded-full overflow-hidden border border-border">
                <div
                  className={cn('h-full rounded-full transition-all duration-500', cat.color)}
                  style={{ width: `${Math.min(100, cat.percent)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="pt-4 mt-4 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground">
        <span>Total Operational Shrinkage</span>
        <span className="font-bold text-rose-600">{formatINR(totalLeakage)} ({totalLeakagePercentage}%)</span>
      </div>
    </Card>
  );
}
