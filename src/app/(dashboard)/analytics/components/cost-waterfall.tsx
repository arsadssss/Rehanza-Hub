'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Layers, ArrowRight } from 'lucide-react';
import { formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { WaterfallStep } from '@/lib/analytics/reports-engine';

interface CostWaterfallProps {
  steps: WaterfallStep[] | null;
  loading: boolean;
}

export function CostWaterfall({ steps, loading }: CostWaterfallProps) {
  if (loading || !steps || steps.length === 0) {
    return (
      <Card className="p-5 sm:p-6">
        <Skeleton className="h-6 w-48 bg-muted mb-4" />
        <div className="space-y-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-10 w-full bg-muted rounded-2xl" />
          ))}
        </div>
      </Card>
    );
  }

  const grossSales = steps[0]?.amount || 0;
  const isEmpty = !grossSales && steps.every((st) => !st.amount);

  return (
    <Card className="p-5 sm:p-6">
      <CardHeader className="p-0 pb-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="h-6 px-2.5 rounded-full border border-primary/30 bg-primary/10 font-bold text-[10px] uppercase tracking-wider text-primary"
              >
                Cost Waterfall
              </Badge>
              <CardTitle className="text-base font-semibold tracking-tight text-foreground">
                Cost Breakdown
              </CardTitle>
            </div>
          </div>
          <div className="text-right">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              Gross Invoice Baseline
            </span>
            <p className="text-lg font-black font-headline text-foreground">{grossSales ? formatINR(grossSales) : '—'}</p>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-0 space-y-2.5">
        {isEmpty ? (
          <p className="py-8 text-center text-sm font-bold text-muted-foreground">No data in this scope.</p>
        ) : steps.map((step, idx) => {
          const isStarting = step.type === 'starting';
          const isFinal = step.type === 'final';
          const isAddition = step.type === 'addition';
          const barWidthPercent = grossSales ? Math.min(100, Math.max(3, Math.abs((step.amount / grossSales) * 100))) : 0;

          return (
            <div
              key={idx}
              className={cn(
                'group p-3 sm:p-3.5 rounded-2xl border transition-all duration-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3',
                isStarting
                ? 'bg-primary/10 border-primary/30'
                : isFinal
                ? 'bg-emerald-500/15 border-emerald-500/40'
                : isAddition
                ? 'bg-primary/10 border-primary/30'
                : 'bg-muted/50 border-border hover:border-primary/30'
              )}
            >
              {/* Step info */}
              <div className="flex items-center gap-3 min-w-0 sm:min-w-[240px]">
                <div
                  className={cn(
                    'flex h-7 w-7 rounded-full items-center justify-center text-xs font-black shrink-0',
                    isStarting
                    ? 'bg-foreground text-white'
                    : isFinal
                    ? 'bg-emerald-500 text-white'
                    : isAddition
                    ? 'bg-primary/10 text-primary'
                    : 'bg-muted/50 text-foreground'
                  )}
                >
                  {idx + 1}
                </div>
                <div className="min-w-0">
                  <h4
                    className={cn(
                      'text-xs sm:text-sm font-bold tracking-tight truncate sm:whitespace-normal',
                      isStarting
                      ? 'text-primary'
                      : isFinal
                      ? 'text-emerald-600 font-black'
                      : 'text-foreground'
                    )}
                  >
                    {step.label}
                  </h4>
                  <p className="text-[10px] text-muted-foreground font-medium">
                    {isStarting
                      ? 'Starting top-line invoice'
                      : isFinal
                      ? 'Final realized ledger profit'
                      : `${step.percentOfGross.toFixed(1)}% of gross sales`}
                  </p>
                  {step.detail && (
                    <p className="mt-0.5 max-w-[520px] text-[10px] leading-snug text-muted-foreground/80">
                      {step.detail}
                    </p>
                  )}
                </div>
              </div>

              {/* Progress bar visual representation */}
              <div className="flex-1 hidden md:block mx-4 min-w-0">
                <div className="h-2 w-full bg-muted/50 rounded-full overflow-hidden border border-border">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all duration-500',
                      isStarting
                      ? 'bg-foreground'
                      : isFinal
                      ? 'bg-emerald-400'
                      : isAddition
                      ? 'bg-primary'
                      : 'bg-rose-500/80'
                    )}
                    style={{ width: `${barWidthPercent}%` }}
                  />
                </div>
              </div>

              {/* Financial values */}
              <div className="flex items-center justify-between sm:justify-end gap-3 sm:min-w-[160px] text-right">
                <div>
                  <span
                    className={cn(
                      'text-xs sm:text-sm font-black font-headline tracking-tight block',
                      isStarting
                      ? 'text-primary'
                      : isFinal
                      ? 'text-emerald-600'
                      : isAddition
                      ? 'text-primary'
                      : 'text-rose-600'
                    )}
                  >
                    {step.amount > 0 && !isStarting && !isFinal ? '+' : ''}
                    {formatINR(step.amount)}
                  </span>
                  <span className="text-[10px] text-muted-foreground font-medium">
                    Run: {formatINR(step.runningTotal)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
