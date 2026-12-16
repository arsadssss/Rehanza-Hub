'use client';

import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINRWithDecimals } from '@/lib/format';
import { Trophy, AlertTriangle, Layers, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  TopReturnRtoItem,
  TopPerformingProductItem,
  TopReturnRtoMode,
} from '@/lib/reconciliation/types';

interface TopTenTablesProps {
  topPerformingProducts?: TopPerformingProductItem[];
  topReturnsRto?: {
    combined: TopReturnRtoItem[];
    returnsOnly: TopReturnRtoItem[];
    rtoOnly: TopReturnRtoItem[];
  };
  loading: boolean;
}

export function TopTenTables({
  topPerformingProducts,
  topReturnsRto,
  loading,
}: TopTenTablesProps) {
  const [returnMode, setReturnMode] = useState<TopReturnRtoMode>('combined');

  if (loading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="bg-card border-border rounded-[1.5rem] p-5 space-y-3 shadow-sm">
          <Skeleton className="h-6 w-48 bg-muted/50" />
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-9 w-full bg-muted/50" />
          ))}
        </Card>
        <Card className="bg-card border-border rounded-[1.5rem] p-5 space-y-3 shadow-sm">
          <Skeleton className="h-6 w-48 bg-muted/50" />
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-9 w-full bg-muted/50" />
          ))}
        </Card>
      </div>
    );
  }

  const performingList = topPerformingProducts || [];
  const currentReturnList =
    returnMode === 'combined'
      ? topReturnsRto?.combined || []
      : returnMode === 'returns_only'
      ? topReturnsRto?.returnsOnly || []
      : topReturnsRto?.rtoOnly || [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* 1. TOP 10 PERFORMING PRODUCTS (Excel Final!A26:B36) */}
      <Card className="bg-card border-border rounded-[1.5rem] overflow-hidden shadow-sm flex flex-col justify-between">
        <div>
          <CardHeader className="pb-3 border-b border-border flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
                <Trophy className="h-5 w-5 text-amber-600" />
                <span>Top 10 Performing Products</span>
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-0.5">
                Highest order volume products (Excel Final sheet parity)
              </p>
            </div>
            <Badge
              variant="outline"
              className="text-[10px] font-bold text-amber-600 bg-amber-500/10 border-amber-400/25 px-2 py-0.5 rounded-full uppercase"
            >
              Order Leaderboard
            </Badge>
          </CardHeader>

          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-muted-foreground font-bold uppercase text-[10px] tracking-wider">
                    <th className="text-center py-2.5 px-3 w-10 font-bold">#</th>
                    <th className="text-left py-2.5 px-3 font-bold">SKU</th>
                    <th className="text-left py-2.5 px-3 font-bold min-w-[120px]">Product</th>
                    <th className="text-right py-2.5 px-3 font-bold">Orders</th>
                    <th className="text-right py-2.5 px-3 font-bold">Revenue</th>
                    <th className="text-right py-2.5 px-3 font-bold">Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-medium">
                  {performingList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-muted-foreground text-xs">
                        No product order records available.
                      </td>
                    </tr>
                  ) : (
                    performingList.map((item) => (
                      <tr key={item.sku} className="hover:bg-muted/50 transition-colors">
                        <td className="py-2 px-3 text-center font-black text-amber-600 text-xs">
                          #{item.rank}
                        </td>
                        <td className="py-2 px-3 font-mono font-bold text-primary">
                          {item.sku}
                        </td>
                        <td
                          className="py-2 px-3 text-foreground truncate max-w-[150px]"
                          title={item.productName}
                        >
                          {item.productName}
                        </td>
                        <td className="py-2 px-3 text-right font-black text-foreground">
                          {item.totalOrders.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-foreground">
                          {formatINRWithDecimals(item.revenue)}
                        </td>
                        <td
                          className={cn(
                            'py-2 px-3 text-right font-black',
                            item.profit >= 0 ? 'text-emerald-600' : 'text-rose-600'
                          )}
                        >
                          {formatINRWithDecimals(item.profit)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </div>
      </Card>

      {/* 2. TOP 10 RETURNS & RTO ANALYSIS (Excel Final!E27:F37 + Selector Final!I27) */}
      <Card className="bg-card border-border rounded-[1.5rem] overflow-hidden shadow-sm flex flex-col justify-between">
        <div>
          <CardHeader className="pb-3 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-rose-600" />
                <span>Top 10 Returns / RTO Analysis</span>
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-0.5">
                Excel parity reverse logistics breakdown with dynamic mode selector
              </p>
            </div>

            {/* Workbook Final!I27 Selector */}
            <div className="inline-flex rounded-full p-1 bg-muted text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setReturnMode('combined')}
                className={cn(
                  'px-3 py-1.5 rounded-full transition-all',
                  returnMode === 'combined'
                    ? 'bg-foreground text-background shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Combined
              </button>
              <button
                type="button"
                onClick={() => setReturnMode('returns_only')}
                className={cn(
                  'px-3 py-1.5 rounded-full transition-all',
                  returnMode === 'returns_only'
                    ? 'bg-foreground text-background shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Returns Only
              </button>
              <button
                type="button"
                onClick={() => setReturnMode('rto_only')}
                className={cn(
                  'px-3 py-1.5 rounded-full transition-all',
                  returnMode === 'rto_only'
                    ? 'bg-foreground text-background shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                RTO Only
              </button>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-muted-foreground font-bold uppercase text-[10px] tracking-wider">
                    <th className="text-center py-2.5 px-3 w-10 font-bold">#</th>
                    <th className="text-left py-2.5 px-3 font-bold">SKU</th>
                    <th className="text-left py-2.5 px-3 font-bold min-w-[120px]">Product</th>
                    <th className="text-right py-2.5 px-3 font-bold">Orders</th>
                    <th className="text-right py-2.5 px-3 font-bold">
                      {returnMode === 'combined'
                        ? 'Returns/RTO'
                        : returnMode === 'returns_only'
                        ? 'Returns'
                        : 'RTO'}
                    </th>
                    <th className="text-right py-2.5 px-3 font-bold">Rate %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-medium">
                  {currentReturnList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-muted-foreground text-xs">
                        No reverse logistics records in this category.
                      </td>
                    </tr>
                  ) : (
                    currentReturnList.map((item) => (
                      <tr key={item.sku} className="hover:bg-muted/50 transition-colors">
                        <td className="py-2 px-3 text-center font-black text-rose-600 text-xs">
                          #{item.rank}
                        </td>
                        <td className="py-2 px-3 font-mono font-bold text-rose-600">
                          {item.sku}
                        </td>
                        <td
                          className="py-2 px-3 text-foreground truncate max-w-[150px]"
                          title={item.productName}
                        >
                          {item.productName}
                        </td>
                        <td className="py-2 px-3 text-right font-medium text-foreground">
                          {item.totalOrders.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2 px-3 text-right font-black text-rose-600">
                          {item.count.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-amber-600">
                          {item.rate}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </div>
      </Card>
    </div>
  );
}

