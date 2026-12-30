'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { PieChart, Sparkles, TrendingUp, AlertTriangle, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ParetoConcentration } from '@/lib/analytics/reports-engine';

interface ParetoAnalysisProps {
  pareto: ParetoConcentration | null;
  loading: boolean;
}

export function ParetoAnalysis({ pareto, loading }: ParetoAnalysisProps) {
  if (loading || !pareto) {
    return (
      <Card className="p-5 sm:p-6">
        <Skeleton className="h-6 w-44 bg-muted mb-4" />
        <div className="grid grid-cols-3 gap-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full bg-muted rounded-2xl" />
          ))}
        </div>
      </Card>
    );
  }

  const {
    totalSkus,
    top20PercentSkuCount,
    revenueSharePercent,
    profitSharePercent,
    returnSharePercent,
    concentrationSummary,
  } = pareto;

  return (
    <Card className="p-5 sm:p-6 space-y-5">
      <CardHeader className="p-0">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="h-6 px-2.5 rounded-full border border-primary/30 bg-primary/10 font-bold text-[10px] uppercase tracking-wider text-primary"
              >
                Pareto 80/20
              </Badge>
              <CardTitle className="text-base font-semibold tracking-tight text-foreground">
                Catalog Mix
              </CardTitle>
            </div>
          </div>
          <Sparkles className="h-5 w-5 text-primary" />
        </div>
      </CardHeader>

      <div className="crm-kpi-grid crm-kpi-grid--three grid grid-cols-3 gap-1.5 sm:gap-4">
        {/* Revenue Concentration */}
        <div className="p-2 sm:p-4 rounded-2xl bg-muted/50 border border-border space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              Top 20% Revenue Share
            </span>
            <span className="text-xs font-bold text-primary">Sales</span>
          </div>
          <div className="text-3xl font-black font-headline text-primary">
            {revenueSharePercent}%
          </div>
          <p className="text-[11px] text-muted-foreground">
            Driven by top {top20PercentSkuCount} products (of {totalSkus} total SKUs)
          </p>
        </div>

        {/* Profit Concentration */}
        <div className="p-2 sm:p-4 rounded-2xl bg-muted/50 border border-border space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              Top 20% Margin Share
            </span>
            <span className="text-xs font-bold text-emerald-600">Profit</span>
          </div>
          <div className="text-3xl font-black font-headline text-emerald-600">
            {profitSharePercent}%
          </div>
          <p className="text-[11px] text-muted-foreground">
            Share of company net profit concentrated in top performers
          </p>
        </div>

        {/* Return Concentration */}
        <div className="p-2 sm:p-4 rounded-2xl bg-muted/50 border border-border space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              Top 20% Return Share
            </span>
            <span className="text-xs font-bold text-rose-600">Reverse Loss</span>
          </div>
          <div className="text-3xl font-black font-headline text-rose-600">
            {returnSharePercent}%
          </div>
          <p className="text-[11px] text-muted-foreground">
            Proportion of all returns caused by the worst {top20PercentSkuCount} SKUs
          </p>
        </div>
      </div>

      <div className="p-3.5 rounded-2xl bg-primary/10 border border-primary/30 flex items-center gap-3">
        <Info className="h-4 w-4 text-primary shrink-0" />
        <p className="text-xs text-primary font-medium">{concentrationSummary}</p>
      </div>
    </Card>
  );
}
