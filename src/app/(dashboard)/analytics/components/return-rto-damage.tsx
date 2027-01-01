'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Truck, RotateCcw, PackageX, AlertCircle } from 'lucide-react';
import { formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ReturnRtoDamageReport } from '@/lib/analytics/reports-engine';

interface ReturnRtoDamageProps {
  report: ReturnRtoDamageReport | null;
  loading: boolean;
}

export function ReturnRtoDamage({ report, loading }: ReturnRtoDamageProps) {
  if (loading || !report) {
    return (
      <Card className="p-5 sm:p-6">
        <Skeleton className="h-6 w-48 bg-muted mb-4" />
        <div className="grid grid-cols-3 gap-3 mb-4">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full bg-muted rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-32 w-full bg-muted rounded-2xl" />
      </Card>
    );
  }

  const {
    totalOrders,
    deliveredOrders,
    deliveredRate,
    returnOrders,
    returnRate,
    rtoOrders,
    rtoRate,
    deliveryFailureRate,
    estimatedRtoLoss,
    estimateAssumptions,
    estimatedReturnLoss,
    totalFailedDeliveryLoss,
    topReturnBleeders,
  } = report;

  return (
    <Card className="p-5 sm:p-6 space-y-6 max-w-full overflow-hidden">
      <CardHeader className="p-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="h-6 px-2.5 rounded-full border border-rose-500/30 bg-rose-500/10 font-bold text-[10px] uppercase tracking-wider text-rose-600"
              >
                Logistics Damage
              </Badge>
              <CardTitle className="text-base font-semibold tracking-tight text-foreground">
                Returns & RTO
              </CardTitle>
            </div>
          </div>
          <div className="text-left sm:text-right">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              Total Logistics Waste
            </span>
            <p className="text-lg font-black font-headline text-rose-600">{formatINR(totalFailedDeliveryLoss)}</p>
          </div>
        </div>
      </CardHeader>

      {/* Hero Metric Cards */}
      <div className="crm-kpi-grid crm-kpi-grid--three grid grid-cols-3 gap-1.5 sm:gap-4">
        {/* Delivery Failure Rate */}
        <div className="p-2 sm:p-4 rounded-2xl bg-muted/50 border border-border space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              Overall Failure Rate
            </span>
            <PackageX className="h-4 w-4 text-rose-600" />
          </div>
          <div className="text-2xl font-black font-headline text-rose-600">
            {deliveryFailureRate}%
          </div>
          <p className="text-[11px] text-muted-foreground">
            {returnOrders + rtoOrders} failed orders of {totalOrders} dispatched
          </p>
        </div>

        {/* Customer Return Damage */}
        <div className="p-2 sm:p-4 rounded-2xl bg-muted/50 border border-border space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              Customer Return Waste
            </span>
            <RotateCcw className="h-4 w-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black font-headline text-amber-600">
            {formatINR(estimatedReturnLoss)}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {returnOrders} customer returns ({returnRate}%) with 2-way freight
          </p>
        </div>

        {/* RTO Courier Damage */}
        <div className="p-2 sm:p-4 rounded-2xl bg-muted/50 border border-border space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              RTO Courier Burn
            </span>
            <Truck className="h-4 w-4 text-primary" />
          </div>
          <div className="text-2xl font-black font-headline text-primary">
            {formatINR(estimatedRtoLoss)}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {rtoOrders} undelivered packages ({rtoRate}%) wasted forward courier
          </p>
        </div>
      </div>

      {/* Top Return Bleeders Table */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-black uppercase tracking-wider text-foreground">
            Disproportionate Return & RTO Contributors (Top 5 Bleeders)
          </h4>
          <span className="text-[10px] text-muted-foreground">Prioritized by estimated logistics loss</span>
        </div>

        <div className="overflow-x-auto w-full max-w-full rounded-[1.25rem] border border-border">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow className="border-b border-border hover:bg-transparent">
                <TableHead className="text-[10px] font-black uppercase text-muted-foreground">SKU</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-muted-foreground text-right">Orders</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-muted-foreground text-right">Customer Returns</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-muted-foreground text-right">RTO Non-Delivery</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-muted-foreground text-right">Combined Failure %</TableHead>
                <TableHead className="text-[10px] font-black uppercase text-muted-foreground text-right">Est. Logistics Burn</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {topReturnBleeders.map((bleeder, idx) => {
                const combinedFailureRate = bleeder.totalOrders > 0
                  ? Math.round(((bleeder.returnOrders + bleeder.rtoOrders) / bleeder.totalOrders) * 100)
                  : 0;

                return (
                  <TableRow key={idx} className="border-b border-border hover:bg-muted/50">
                    <TableCell className="py-2.5">
                      <span className="font-mono text-xs font-black text-foreground block">{bleeder.sku}</span>
                      <span title={bleeder.productName} className="text-[10px] text-muted-foreground line-clamp-2 break-words">{bleeder.productName}</span>
                    </TableCell>
                    <TableCell className="text-right py-2.5 text-xs font-semibold text-foreground">
                      {bleeder.totalOrders}
                    </TableCell>
                    <TableCell className="text-right py-2.5 text-xs text-amber-600 font-semibold">
                      {bleeder.returnOrders} ({bleeder.returnRate}%)
                    </TableCell>
                    <TableCell className="text-right py-2.5 text-xs text-primary font-semibold">
                      {bleeder.rtoOrders} ({bleeder.rtoRate}%)
                    </TableCell>
                    <TableCell className="text-right py-2.5">
                      <span
                        className={cn(
                          'inline-flex items-center text-xs font-bold px-2.5 py-0.5 rounded-full border',
                          combinedFailureRate > 35
                          ? 'bg-rose-500/15 border-rose-500/30 text-rose-600'
                          : 'bg-amber-500/15 border-amber-500/30 text-amber-600'
                        )}
                      >
                        {combinedFailureRate}%
                      </span>
                    </TableCell>
                    <TableCell className="text-right py-2.5 text-xs font-headline font-black text-rose-600">
                      {formatINR(bleeder.estimatedLoss)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>
          <p className="px-5 pb-4 text-xs text-muted-foreground">{estimateAssumptions}</p>
    </Card>
  );
}
