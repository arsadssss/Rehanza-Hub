'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { MarginTrapSku } from '@/lib/analytics/reports-engine';

interface MarginTrapsTableProps {
  marginTraps: MarginTrapSku[] | null;
  loading: boolean;
}

export function MarginTrapsTable({ marginTraps, loading }: MarginTrapsTableProps) {
  if (loading || !marginTraps) {
    return (
      <Card className="p-5 sm:p-6">
        <Skeleton className="h-6 w-48 bg-muted mb-4" />
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-full bg-muted rounded-2xl" />
          ))}
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-5 sm:p-6 max-w-full overflow-hidden">
      <CardHeader className="p-0 pb-5 flex flex-row items-center justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="h-6 px-2.5 rounded-full border border-rose-500/30 bg-rose-500/10 font-bold text-[10px] uppercase tracking-wider text-rose-600"
            >
              Diagnostic
            </Badge>
            <CardTitle className="text-base font-semibold tracking-tight text-foreground">
              Margin Traps
            </CardTitle>
          </div>
        </div>
        <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
      </CardHeader>

      <CardContent className="p-0 max-w-full overflow-hidden">
        {marginTraps.length === 0 ? (
          <div className="p-8 text-center rounded-2xl bg-muted/50 border border-border">
            <p className="text-sm font-semibold text-emerald-600">Zero Margin Traps Detected</p>
            <p className="text-xs text-muted-foreground mt-1">
              All high-volume products in this period are operating at non-negative margins.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto w-full max-w-full rounded-[1.25rem] border border-border overflow-hidden">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow className="border-b border-border hover:bg-transparent">
                  <TableHead className="text-[10px] font-black uppercase text-muted-foreground">Product / SKU</TableHead>
                  <TableHead className="text-[10px] font-black uppercase text-muted-foreground text-right">Revenue</TableHead>
                  <TableHead className="text-[10px] font-black uppercase text-muted-foreground text-right">Net Profit / Loss</TableHead>
                  <TableHead className="text-[10px] font-black uppercase text-muted-foreground text-right">Margin</TableHead>
                  <TableHead className="text-[10px] font-black uppercase text-muted-foreground text-right">Return / RTO %</TableHead>
                  <TableHead className="text-[10px] font-black uppercase text-muted-foreground">Diagnostic Root Cause</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {marginTraps.map((trap, idx) => (
                  <TableRow key={idx} className="border-b border-border hover:bg-muted/50">
                    <TableCell className="py-3">
                      <div className="space-y-0.5">
                        <span className="font-mono text-xs font-black text-foreground block">{trap.sku}</span>
                        <span className="text-[11px] text-muted-foreground line-clamp-1 max-w-[220px]">
                          {trap.productName}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right py-3 font-semibold text-xs text-foreground">
                      {formatINR(trap.revenue)}
                    </TableCell>
                    <TableCell className="text-right py-3 font-headline font-black text-xs text-rose-600">
                      {formatINR(trap.profit)}
                    </TableCell>
                    <TableCell className="text-right py-3">
                      <span className="inline-flex items-center text-xs font-bold px-2.5 py-0.5 rounded-full bg-rose-500/10 text-rose-600 border border-rose-500/20">
                        {trap.profitMargin !== null ? `${trap.profitMargin}%` : 'N/A'}
                      </span>
                    </TableCell>
                    <TableCell className="text-right py-3 text-xs text-foreground">
                      <span className="font-semibold text-rose-600">{trap.returnRate}%</span>
                      <span className="text-muted-foreground mx-1">/</span>
                      <span className="text-amber-600">{trap.rtoRate}%</span>
                    </TableCell>
                    <TableCell className="py-3 text-xs text-foreground max-w-[320px]">
                      {trap.diagnosis}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
