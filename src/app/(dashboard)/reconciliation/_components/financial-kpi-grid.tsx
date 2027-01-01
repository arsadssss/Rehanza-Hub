'use client';

import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINRWithDecimals } from '@/lib/format';
import {
  TrendingUp,
  TrendingDown,
  ShoppingCart,
  Wallet,
  CheckCircle2,
  PackageCheck,
  AlertTriangle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { FinancialSummary } from '@/lib/reconciliation/types';

interface FinancialKpiGridProps {
  summary: FinancialSummary | null;
  loading: boolean;
  platform?: string;
}

export function FinancialKpiGrid({ summary, loading, platform = 'Meesho' }: FinancialKpiGridProps) {
  if (loading || !summary) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={i}
            className="bg-card border border-border p-5 rounded-[1.5rem] space-y-3"
          >
            <div className="flex justify-between items-center">
              <Skeleton className="h-4 w-20 bg-muted/50" />
              <Skeleton className="h-8 w-8 rounded-xl bg-muted/50" />
            </div>
            <Skeleton className="h-8 w-28 bg-muted/50" />
            <Skeleton className="h-3 w-20 bg-muted/50" />
          </div>
        ))}
      </div>
    );
  }

  const {
    totalSalesInvoice,
    settlementAmount,
    finalPayoutNetProfit,
    orders,
  } = summary;

  const isNetProfitPositive = finalPayoutNetProfit >= 0;
  const pendingCost = summary.pendingCost;

  return (
    <div className="space-y-4">
      {pendingCost && pendingCost.skuCount > 0 && (
        <div className="flex items-start gap-3 rounded-[1.5rem] border border-amber-500/40 bg-amber-500/10 px-5 py-4">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
          <p className="text-sm font-medium text-foreground">
            Cost pending for {pendingCost.skuCount}{' '}
            {pendingCost.skuCount === 1 ? 'SKU' : 'SKUs'} (
            {pendingCost.skus.slice(0, 3).join(', ')}
            {pendingCost.skuCount > 3
              ? ` +${pendingCost.skuCount - 3} more`
              : ''}
            ) — {pendingCost.orderUnits.toLocaleString('en-IN')} units,{' '}
            {formatINRWithDecimals(pendingCost.settlementAmount)} settlement.
            Net Profit above counts their purchase cost as ₹0, so it is
            overstated until costs are added in SKU Cost Master.
          </p>
        </div>
      )}
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
      {/* 1. Total Sales (Invoice) */}
      <Card className="finexy-card-black transition-all">
        <CardContent className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-[0.14em] finexy-sub">
              Total Sales
            </span>
            <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary">
              <ShoppingCart className="h-4 w-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl lg:text-2xl xl:text-[26px] font-black font-headline tracking-tight text-white truncate">
            {formatINRWithDecimals(totalSalesInvoice)}
          </div>
          <p className="text-xs finexy-sub font-medium">
            {platform === 'Meesho' ? 'Supplier Discounted Price' : 'Sale Amount'}
          </p>
        </CardContent>
      </Card>

      {/* 2. Settlement Amount */}
      <Card className="finexy-card-orange transition-all">
        <CardContent className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-[0.14em] finexy-sub">
              Settlement
            </span>
            <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl lg:text-2xl xl:text-[26px] font-black font-headline tracking-tight text-white truncate">
            {formatINRWithDecimals(settlementAmount)}
          </div>
          <p className="text-xs finexy-sub font-medium">
            Bank Settlement Amount
          </p>
        </CardContent>
      </Card>

      {/* 3. Net Profit / Payout */}
      <Card
        className={cn(
          'rounded-[1.5rem] transition-all shadow-sm border',
          isNetProfitPositive
            ? 'border-emerald-500/40 bg-emerald-500/10 hover:border-emerald-500/60'
            : 'border-rose-500/40 bg-rose-500/10 hover:border-rose-500/60'
        )}
      >
        <CardContent className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-[0.14em] text-muted-foreground">
              Net Profit
            </span>
            <Badge
              variant="outline"
              className={cn(
                'font-black text-[11px] tracking-widest px-2 py-0.5 rounded-full uppercase',
                isNetProfitPositive
                  ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-600'
                  : 'border-rose-400/40 bg-rose-500/20 text-rose-600'
              )}
            >
              {isNetProfitPositive ? (
                <span className="flex items-center gap-1">
                  <TrendingUp className="h-3 w-3" /> PROFIT
                </span>
              ) : (
                <span className="flex items-center gap-1">
                  <TrendingDown className="h-3 w-3" /> LOSS
                </span>
              )}
            </Badge>
          </div>
          <div
            className={cn(
              'text-xl sm:text-2xl lg:text-2xl xl:text-[26px] font-black font-headline tracking-tight truncate',
              isNetProfitPositive ? 'text-emerald-600' : 'text-rose-600'
            )}
          >
            {formatINRWithDecimals(finalPayoutNetProfit)}
          </div>
          <p className="text-xs text-muted-foreground font-medium">
            Final Realized Payout
          </p>
        </CardContent>
      </Card>

      {/* 4. Total Orders */}
      <Card className="bg-card border-border rounded-[1.5rem] hover:border-foreground/20 transition-all shadow-sm">
        <CardContent className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-[0.14em] text-muted-foreground">
              Total Quantity
            </span>
            <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary">
              <PackageCheck className="h-4 w-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl lg:text-2xl xl:text-[26px] font-black font-headline tracking-tight text-foreground">
            {orders.totalOrders.toLocaleString('en-IN')}
          </div>
          <p className="text-xs text-muted-foreground font-medium">
            Units across orders
          </p>
        </CardContent>
      </Card>

      {/* 5. Delivered Orders */}
      <Card className="bg-card border-border rounded-[1.5rem] hover:border-foreground/20 transition-all shadow-sm">
        <CardContent className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-[0.14em] text-muted-foreground">
              Delivered
            </span>
            <Badge
              variant="outline"
              className="text-xs font-bold border-emerald-400/30 text-emerald-600 bg-emerald-500/10 px-2 py-0.5"
            >
              {orders.deliveredRate}%
            </Badge>
          </div>
          <div className="text-xl sm:text-2xl lg:text-2xl xl:text-[26px] font-black font-headline tracking-tight text-emerald-600">
            {orders.deliveredOrders.toLocaleString('en-IN')}
          </div>
          <p className="text-xs text-muted-foreground font-medium">
            Fulfilled successfully
          </p>
        </CardContent>
      </Card>

      {/* 6. Net Orders */}
      <Card className="bg-card border-border rounded-[1.5rem] hover:border-foreground/20 transition-all shadow-sm">
        <CardContent className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-[0.14em] text-muted-foreground">
              Net Orders
            </span>
            <div className="h-8 w-8 rounded-full bg-amber-500/10 flex items-center justify-center text-amber-600">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl lg:text-2xl xl:text-[26px] font-black font-headline tracking-tight text-foreground">
            {orders.netOrders.toLocaleString('en-IN')}
          </div>
          <p className="text-xs text-muted-foreground font-medium">
            Delivered + Exchange + Return
          </p>
        </CardContent>
      </Card>
    </div>
    </div>
  );
}
