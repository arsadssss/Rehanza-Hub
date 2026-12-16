'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Landmark, ArrowRight, ShieldCheck, AlertCircle } from 'lucide-react';
import { formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { SettlementIntelligence } from '@/lib/analytics/reports-engine';

interface SettlementIntelligenceCardProps {
  intelligence: SettlementIntelligence | null;
  loading: boolean;
}

export function SettlementIntelligenceCard({ intelligence, loading }: SettlementIntelligenceCardProps) {
  if (loading || !intelligence) {
    return (
      <Card className="p-5 sm:p-6">
        <Skeleton className="h-6 w-44 bg-muted mb-4" />
        <div className="grid grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-20 w-full bg-muted rounded-2xl" />
          ))}
        </div>
      </Card>
    );
  }

  const {
    invoicedAmount,
    settledAmount,
    invoicedToSettledGap,
    averageDeductionPerOrder,
    settlementEfficiencyRate,
    awaitingPaymentCount,
    disputedOrNegativeOrdersCount,
  } = intelligence;

  return (
    <Card className="p-5 sm:p-6 flex flex-col justify-between">
      <div>
        <CardHeader className="p-0 pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="h-6 px-2.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 font-bold text-[10px] uppercase tracking-wider text-emerald-600"
              >
                Settlement IQ
              </Badge>
              <CardTitle className="text-base font-semibold tracking-tight text-foreground">
                Settlement
              </CardTitle>
            </div>
            <Landmark className="h-4 w-4 text-emerald-600" />
          </div>
        </CardHeader>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-1">
          {/* Invoiced to Settled Gap */}
          <div className="p-4 rounded-2xl bg-muted/50 border border-border space-y-1">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground block">
              Invoiced vs Settled Gap
            </span>
            <div className="text-xl font-black font-headline text-amber-600">
              {formatINR(invoicedToSettledGap)}
            </div>
            <p className="text-[10px] text-muted-foreground">
              Total marketplace withholding (freight, commissions, taxes)
            </p>
          </div>

          {/* Settlement Efficiency Rate */}
          <div className="p-4 rounded-2xl bg-muted/50 border border-border space-y-1">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground block">
              Cash Realization Rate
            </span>
            <div className="text-xl font-black font-headline text-emerald-600">
              {settlementEfficiencyRate.toFixed(1)}%
            </div>
            <p className="text-[10px] text-muted-foreground">
              Direct cash yield from every ₹100 of gross sales
            </p>
          </div>

          {/* Average Deduction per Order */}
          <div className="p-4 rounded-2xl bg-muted/50 border border-border space-y-1">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground block">
              Avg Deduction / Order
            </span>
            <div className="text-xl font-black font-headline text-foreground">
              {formatINR(averageDeductionPerOrder)}
            </div>
            <p className="text-[10px] text-muted-foreground">
              Mean platform cost drag per dispatched sub-order
            </p>
          </div>

          {/* Awaiting & Disputed */}
          <div className="p-4 rounded-2xl bg-muted/50 border border-border space-y-1">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground block">
              Disputed / Zero Payouts
            </span>
            <div className="text-xl font-black font-headline text-rose-600">
              {disputedOrNegativeOrdersCount} Orders
            </div>
            <p className="text-[10px] text-muted-foreground">
              Orders with negative payout or recovery deductions
            </p>
          </div>
        </div>
      </div>

      <div className="pt-4 mt-4 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground">
        <span>Bank Settled Amount</span>
        <span className="font-bold text-emerald-600">{formatINR(settledAmount)}</span>
      </div>
    </Card>
  );
}
