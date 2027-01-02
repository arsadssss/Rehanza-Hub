'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINRWithDecimals, formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  Sparkles,
  TrendingUp,
  AlertTriangle,
  Award,
  TrendingDown,
  ShieldCheck,
  Package,
  CheckCircle2,
  HelpCircle,
} from 'lucide-react';
import {
  DecisionEngineSummary,
  SkuDecisionRecommendation,
} from '@/lib/reconciliation/decision-engine';
import { SkuProfitabilityMetric } from '@/lib/reconciliation/types';

interface BusinessIntelligenceProps {
  decisionSummary: DecisionEngineSummary | null;
  topProfitSku: SkuProfitabilityMetric | null;
  worstProfitSku: SkuProfitabilityMetric | null;
  loading: boolean;
  periodLabel: string;
  /**
   * Explicit data state (R-01). 'empty' = scope loaded but 0 SKUs,
   * 'unavailable' = fetch failed. Neither may render a healthy claim.
   * Omitted = legacy behaviour (skeleton until summary arrives).
   */
  state?: 'loading' | 'ready' | 'empty' | 'unavailable';
  /** Some account/platform slices failed — figures are partial. */
  partial?: boolean;
}

export function BusinessIntelligence({
  decisionSummary,
  topProfitSku,
  worstProfitSku,
  loading,
  periodLabel,
  state,
  partial,
}: BusinessIntelligenceProps) {
  if (state === 'unavailable' || state === 'empty' || decisionSummary?.totalSkus === 0) {
    const unavailable = state === 'unavailable';
    return (
      <Card className="rounded-[1.5rem] border border-border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-amber-500/10 rounded-xl text-amber-600">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="space-y-0.5">
            <h3 className="text-sm font-black text-foreground">
              {unavailable ? 'Business Intelligence Unavailable' : 'No Data for the Selected Scope'}
            </h3>
            <p className="text-xs text-muted-foreground">
              {unavailable
                ? 'SKU insights could not be loaded for the selected account, platform and period. No health conclusion is shown — please refresh.'
                : '0 SKUs evaluated in the selected account, platform and period. This is missing data, not a healthy portfolio.'}
            </p>
          </div>
        </div>
      </Card>
    );
  }

  if (loading || state === 'loading' || !decisionSummary) {
    return (
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <div className="space-y-2">
            <Skeleton className="h-6 w-56 bg-white/10" />
            <Skeleton className="h-4 w-40 bg-white/5" />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <Card
              key={i}
              className="relative overflow-hidden rounded-[1.5rem] border border-border bg-card p-6 shadow-sm space-y-3"
            >
              <Skeleton className="h-4 w-28 bg-white/10" />
              <Skeleton className="h-6 w-36 bg-white/10" />
              <Skeleton className="h-4 w-full bg-white/5" />
              <Skeleton className="h-12 w-full rounded-xl bg-white/5" />
            </Card>
          ))}
        </div>
      </div>
    );
  }

  const { bestOpportunity, highestRiskSku, largestLossSku } = decisionSummary;

  // Determine Most Profitable SKU strictly validating cost status
  // If cost is pending, suppress false profitability claim
  const isTopProfitCostConfigured = topProfitSku?.costStatus === 'configured';
  const displayTopProfitSku = isTopProfitCostConfigured ? topProfitSku : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
            <Sparkles className="h-4 w-4" />
          </div>
          <h2 className="text-lg font-black tracking-tight text-foreground font-headline">
            Insights
          </h2>
        </div>
        <div className="flex items-center gap-2">
          {partial && (
            <Badge
              variant="outline"
              className="px-3 py-1 rounded-full border border-amber-500/40 bg-amber-500/10 text-amber-700 text-[10px] font-bold uppercase tracking-wider"
            >
              Partial data
            </Badge>
          )}
          <Badge
            variant="outline"
            className="px-3 py-1 rounded-full border border-primary/30 bg-primary/10 text-primary text-[10px] font-bold uppercase tracking-wider"
          >
            {decisionSummary.totalSkus} SKUs Evaluated
          </Badge>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {/* CARD A: TOP SCALING OPPORTUNITY */}
        <Card className="relative overflow-hidden rounded-[1.5rem] border border-border bg-card p-6 shadow-sm transition-all duration-300 hover:border-emerald-500/40 group flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-600">
                Top Scaling Opportunity
              </span>
              <div className="p-2 bg-emerald-500/10 rounded-xl text-emerald-600">
                <TrendingUp className="h-4 w-4" />
              </div>
            </div>

            {bestOpportunity ? (
              <>
                <div>
                  <h3 className="text-base font-black text-foreground font-mono truncate" title={bestOpportunity.sku}>
                    {bestOpportunity.sku}
                  </h3>
                  <p className="text-[11px] text-foreground line-clamp-1 mt-0.5" title={bestOpportunity.productName}>
                    {bestOpportunity.productName}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border',
                      bestOpportunity.decision === 'SCALE'
                        ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/40'
                        : 'bg-primary/10 text-primary border-primary/30'
                    )}
                  >
                    {bestOpportunity.decision}
                  </Badge>
                  <span className="text-xs font-black text-foreground">
                    {bestOpportunity.metrics.totalOrders} units
                  </span>
                  <span className="text-xs font-black text-emerald-600">
                    {formatINR(bestOpportunity.metrics.profit)}
                  </span>
                </div>

                <p className="text-[11px] text-foreground leading-snug line-clamp-2">
                  {bestOpportunity.primaryReason}
                </p>
              </>
            ) : (
              <div className="py-6 text-center text-muted-foreground text-xs font-semibold">
                No scaling opportunity identified in current period.
              </div>
            )}
          </div>

          {bestOpportunity && (
            <div className="pt-3 border-t border-border mt-3 text-[10px] text-emerald-700 font-medium truncate">
              {bestOpportunity.action}
            </div>
          )}
        </Card>

        {/* CARD B: HIGHEST BUSINESS RISK */}
        <Card className="relative overflow-hidden rounded-[1.5rem] border border-border bg-card p-6 shadow-sm transition-all duration-300 hover:border-rose-500/40 group flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-rose-600">
                Highest Business Risk
              </span>
              <div className="p-2 bg-rose-500/10 rounded-xl text-rose-600">
                <AlertTriangle className="h-4 w-4" />
              </div>
            </div>

            {highestRiskSku ? (
              <>
                <div>
                  <h3 className="text-base font-black text-foreground font-mono truncate" title={highestRiskSku.sku}>
                    {highestRiskSku.sku}
                  </h3>
                  <p className="text-[11px] text-foreground line-clamp-1 mt-0.5" title={highestRiskSku.productName}>
                    {highestRiskSku.productName}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border bg-rose-500/10 text-rose-700 border-rose-500/40"
                  >
                    {highestRiskSku.decision}
                  </Badge>
                  <span className="text-xs font-bold text-foreground">
                    Risk Score: <span className="font-black text-rose-600">{highestRiskSku.riskScore}/100</span>
                  </span>
                </div>

                <p className="text-[11px] text-rose-600 font-medium leading-snug line-clamp-2">
                  {highestRiskSku.primaryReason}
                </p>
              </>
            ) : (
              <div className="py-6 text-center text-muted-foreground text-xs font-semibold">
                No high risk SKUs detected.
              </div>
            )}
          </div>

          {highestRiskSku && (
            <div className="pt-3 border-t border-border mt-3 text-[10px] text-rose-700 font-medium truncate">
              {highestRiskSku.action}
            </div>
          )}
        </Card>

        {/* CARD C: MOST PROFITABLE SKU */}
        <Card className="relative overflow-hidden rounded-[1.5rem] border border-border bg-card p-6 shadow-sm transition-all duration-300 hover:border-amber-500/40 group flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-600">
                Most Profitable SKU
              </span>
              <div className="p-2 bg-amber-500/10 rounded-xl text-amber-600">
                <Award className="h-4 w-4" />
              </div>
            </div>

            {displayTopProfitSku ? (
              <>
                <div>
                  <h3 className="text-base font-black text-foreground font-mono truncate" title={displayTopProfitSku.sku}>
                    {displayTopProfitSku.sku}
                  </h3>
                  <p className="text-[11px] text-foreground line-clamp-1 mt-0.5" title={displayTopProfitSku.productName}>
                    {displayTopProfitSku.productName}
                  </p>
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-black font-headline text-emerald-600">
                    {formatINRWithDecimals(displayTopProfitSku.profit)}
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[10px] font-bold border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 px-1.5 py-0.5"
                  >
                    {displayTopProfitSku.profitMargin}% Margin
                  </Badge>
                </div>

                <p className="text-[11px] text-foreground font-medium">
                  {displayTopProfitSku.totalOrders} units sold • {displayTopProfitSku.deliveredOrders} delivered
                </p>
              </>
            ) : (
              <div className="py-6 text-center text-muted-foreground text-xs font-semibold space-y-1">
                <p className="text-amber-700 font-bold">Cost Pending</p>
                <p className="text-[11px] text-muted-foreground">
                  Configure unit costs in SKU Cost Master to display audited profitability.
                </p>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-border mt-3 text-[10px] text-muted-foreground font-medium flex items-center justify-between">
            <span>Verified Profitability</span>
            {isTopProfitCostConfigured ? (
              <span className="text-emerald-600 flex items-center gap-1 font-bold">
                <CheckCircle2 className="h-3 w-3" /> Configured
              </span>
            ) : (
              <span className="text-amber-600 flex items-center gap-1 font-bold">
                <HelpCircle className="h-3 w-3" /> Cost Pending
              </span>
            )}
          </div>
        </Card>

        {/* CARD D: LARGEST LOSS DRIVER */}
        <Card className="relative overflow-hidden rounded-[1.5rem] border border-border bg-card p-6 shadow-sm transition-all duration-300 hover:border-rose-500/40 group flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-rose-600">
                Largest Loss Driver
              </span>
              <div className="p-2 bg-rose-500/10 rounded-xl text-rose-600">
                <TrendingDown className="h-4 w-4" />
              </div>
            </div>

            {worstProfitSku && worstProfitSku.profit < 0 ? (
              <>
                <div>
                  <h3 className="text-base font-black text-foreground font-mono truncate" title={worstProfitSku.sku}>
                    {worstProfitSku.sku}
                  </h3>
                  <p className="text-[11px] text-foreground line-clamp-1 mt-0.5" title={worstProfitSku.productName}>
                    {worstProfitSku.productName}
                  </p>
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-black font-headline text-rose-600">
                    {formatINRWithDecimals(worstProfitSku.profit)}
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[10px] font-bold border border-rose-500/30 bg-rose-500/10 text-rose-700 px-1.5 py-0.5"
                  >
                    Loss Leader
                  </Badge>
                </div>

                <p className="text-[11px] text-rose-600 font-medium leading-snug line-clamp-2">
                  {worstProfitSku.returnOrders} customer returns ({worstProfitSku.returnRate}%) & {worstProfitSku.rtoOrders} RTO units
                </p>
              </>
            ) : largestLossSku && largestLossSku.metrics.profit < 0 ? (
              <>
                <div>
                  <h3 className="text-base font-black text-foreground font-mono truncate" title={largestLossSku.sku}>
                    {largestLossSku.sku}
                  </h3>
                  <p className="text-[11px] text-foreground line-clamp-1 mt-0.5" title={largestLossSku.productName}>
                    {largestLossSku.productName}
                  </p>
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-black font-headline text-rose-600">
                    {formatINRWithDecimals(largestLossSku.metrics.profit)}
                  </span>
                </div>

                <p className="text-[11px] text-rose-600 font-medium leading-snug line-clamp-2">
                  {largestLossSku.primaryReason}
                </p>
              </>
            ) : (
              <div className="py-6 text-center text-muted-foreground text-xs font-semibold space-y-1">
                <p className="text-emerald-600 font-bold">Zero Loss Drivers</p>
                <p className="text-[11px] text-muted-foreground">
                  All analyzed SKUs generated positive net cashflow in this period.
                </p>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-border mt-3 text-[10px] text-muted-foreground font-medium truncate">
            {worstProfitSku && worstProfitSku.profit < 0
              ? 'Recommendation: Review return causes and reduce catalog bid'
              : 'Portfolio health is stable'}
          </div>
        </Card>
      </div>
    </div>
  );
}

