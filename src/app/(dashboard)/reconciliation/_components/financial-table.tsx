'use client';

import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ShowHideToggle } from './show-hide-toggle';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINRWithDecimals } from '@/lib/format';
import { cn } from '@/lib/utils';
import { FinancialSummary } from '@/lib/reconciliation/types';

interface FinancialTableProps {
  platform?: string;
  summary: FinancialSummary | null;
  loading: boolean;
}

interface TableRow {
  metric: string;
  source: string;
  amount: number;
  type: 'Revenue' | 'Settlement' | 'Cost' | 'Fee' | 'Tax' | 'Recovery' | 'Profit';
  signType: 'inflow' | 'expense' | 'neutral';
}

const CLASSIFICATION_STYLES: Record<string, { bg: string; text: string; border: string }> = {
  Revenue: { bg: 'bg-primary/10', text: 'text-primary', border: 'border-primary/30' },
  Settlement: { bg: 'bg-primary/10', text: 'text-primary', border: 'border-primary/30' },
  Cost: { bg: 'bg-rose-500/10', text: 'text-rose-600', border: 'border-rose-400/30' },
  Fee: { bg: 'bg-amber-500/10', text: 'text-amber-600', border: 'border-amber-400/30' },
  Tax: { bg: 'bg-primary/10', text: 'text-primary', border: 'border-primary/30' },
  Recovery: { bg: 'bg-[#9b742d]/15', text: 'text-[#8a621d] dark:text-amber-200', border: 'border-[#9b742d]/30' },
  Profit: { bg: 'bg-emerald-500/10', text: 'text-emerald-600', border: 'border-emerald-400/30' },
};

export function FinancialTable({ summary, loading, platform = 'Meesho' }: FinancialTableProps) {
  const [showTable, setShowTable] = useState(false);
  if (loading || !summary) {
    return (
      <Card className="bg-card border-border rounded-[1.5rem] overflow-hidden p-6 space-y-3">
        <Skeleton className="h-6 w-44 bg-muted/50" />
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Skeleton key={i} className="h-10 w-full bg-muted/50" />
        ))}
      </Card>
    );
  }

  const {
    totalSalesInvoice,
    settlementAmount,
    costs,
    orderLevelWorkingSheetProfit,
    a24NetCashflow,
    finalPayoutNetProfit,
  } = summary;

  const rows: TableRow[] = [
    {
      metric: 'Total Sales (Invoice)',
      source: platform === 'Meesho' ? 'Upload Order: Supplier Discounted Price (Col L)' : `${platform} orders file: sale amount`,
      amount: totalSalesInvoice,
      type: 'Revenue',
      signType: 'inflow',
    },
    {
      metric: 'Settlement Amount',
      source: platform === 'Meesho' ? 'Upload Payments: Bank Final Settlement Amount (Col N)' : `${platform} settlement file: settled amount`,
      amount: settlementAmount,
      type: 'Settlement',
      signType: 'inflow',
    },
    {
      metric: 'Purchase Cost (COGS)',
      source: 'SKU Cost Master: Quantity × Unit Cost',
      amount: costs.purchaseCost,
      type: 'Cost',
      signType: 'expense',
    },
    {
      metric: 'Packaging Cost',
      source: 'SKU Cost Master: Per-unit packaging',
      amount: costs.packagingCost,
      type: 'Cost',
      signType: 'expense',
    },
    {
      metric: 'Shipping Cost (Forward)',
      source: platform === 'Meesho' ? 'Upload Payments AD: Shipping Charge (Incl. GST)' : `${platform} settlement: shipping charge (already in settlement)`,
      amount: costs.shippingCost,
      type: 'Fee',
      signType: 'expense',
    },
    {
      metric: 'Return Shipping Cost',
      source: platform === 'Meesho' ? 'Upload Payments AB: Return Shipping Charge (Incl. GST)' : `${platform} settlement: return shipping (already in settlement)`,
      amount: costs.returnShippingCost,
      type: 'Fee',
      signType: 'expense',
    },
    {
      metric: platform === 'Meesho' ? 'RM Ads Cost' : 'Ads Cost',
      source: platform === 'Meesho' ? 'Upload RM Ads H: Total Ads Cost (incl. GST)' : 'Ads file: total ad spend incl. GST',
      amount: costs.adsCost,
      type: 'Cost',
      signType: 'expense',
    },
    {
      metric: 'Recovery Fees',
      source: costs.recoveryReason || (platform === 'Meesho' ? 'Upload Payments AN: Recovery' : `${platform} settlement: recovery`),
      amount: costs.recoveryFees,
      type: 'Recovery',
      signType: 'expense',
    },
    {
      metric: 'Claims / Compensation',
      source: costs.claimReason || (platform === 'Meesho' ? 'Upload Payments AM: Claims' : `${platform} settlement: claims`),
      amount: costs.claims,
      type: 'Recovery',
      signType: 'inflow',
    },
    {
      metric: 'TCS (Tax Collected at Source)',
      source: platform === 'Meesho' ? 'Upload Payments AI: Creditable Tax (1%)' : `${platform} settlement: TCS`,
      amount: costs.tcs,
      type: 'Tax',
      signType: 'expense',
    },
    {
      metric: 'TDS (Section 194-O)',
      source: platform === 'Meesho' ? 'Upload Payments AK: Creditable Tax Withholding (0.1%)' : `${platform} settlement: TDS`,
      amount: costs.tds,
      type: 'Tax',
      signType: 'expense',
    },
    {
      metric: 'Fixed Platform Fee',
      source: platform === 'Meesho' ? 'Upload Payments Z: Fixed Fee (Incl. GST)' : `${platform} settlement: fixed fee (already in settlement)`,
      amount: costs.fixedFee,
      type: 'Fee',
      signType: costs.fixedFee === 0 ? 'neutral' : 'expense',
    },
    {
      metric: `${platform} Commission`,
      source: platform === 'Meesho' ? 'Upload Payments W: Meesho Commission' : 'Settlement file: commission',
      amount: costs.meeshoCommission,
      type: 'Fee',
      signType: costs.meeshoCommission === 0 ? 'neutral' : 'expense',
    },
    {
      metric: 'Warehousing Fee',
      source: platform === 'Meesho' ? 'Upload Payments AA: Warehousing Fee' : `${platform} settlement: warehousing fee`,
      amount: costs.warehousingFee,
      type: 'Fee',
      signType: costs.warehousingFee === 0 ? 'neutral' : 'expense',
    },
    ...(costs.nonOrderSettlement
      ? [
          {
            metric: 'Non-Order Settlement',
            source:
              platform === 'Amazon'
                ? 'Service fee rows (no order), included in settlement'
                : platform === 'Myntra'
                ? 'NOD rows (no order), included in settlement'
                : 'Non-order charges/credits, included in settlement',
            amount: costs.nonOrderSettlement,
            type: 'Fee' as const,
            signType: costs.nonOrderSettlement < 0 ? ('expense' as const) : ('inflow' as const),
          },
        ]
      : []),
    {
      metric: 'Return Filing Charge',
      source: costs.returnFilingMonths
        ? `Monthly filing rate x ${costs.returnFilingMonths} month${costs.returnFilingMonths === 1 ? '' : 's'} in period (prorated by calendar month; charged even in a fee-only period with no orders)`
        : 'Administrative filing charge',
      amount: costs.returnFilingCharge ? -Math.abs(costs.returnFilingCharge) : 0,
      type: 'Fee',
      signType: costs.returnFilingCharge === 0 ? 'neutral' : 'expense',
    },
    {
      metric: 'Working Sheet Order Profit',
      source: 'Order-level settlement - cost - packaging',
      amount: orderLevelWorkingSheetProfit,
      type: 'Profit',
      signType: orderLevelWorkingSheetProfit >= 0 ? 'inflow' : 'expense',
    },
    {
      metric: 'Intermediate Cashflow (A24)',
      source: 'Settlement - All Expenses',
      amount: a24NetCashflow,
      type: 'Settlement',
      signType: a24NetCashflow >= 0 ? 'inflow' : 'expense',
    },
    {
      metric: 'Final Realized Net Profit / Payout',
      source: platform === 'Meesho' ? 'Meesho final profit formula' : 'Settlement - purchase cost - packaging - ads + TCS + TDS',
      amount: finalPayoutNetProfit,
      type: 'Profit',
      signType: finalPayoutNetProfit >= 0 ? 'inflow' : 'expense',
    },
  ];

  return (
    <Card className="bg-card border-border rounded-[1.5rem] overflow-hidden shadow-sm">
      <CardHeader className="pb-3 border-b border-border flex flex-row items-center justify-between gap-3">
        <div>
          <CardTitle className="text-base font-semibold text-foreground">
            Comprehensive Financial Ledger
          </CardTitle>
          <p className="text-sm text-muted-foreground mt-0.5">
            Reconciliation breakdown and classifications
          </p>
        </div>
        <ShowHideToggle open={showTable} onToggle={() => setShowTable((v) => !v)} label="Financial Ledger table" />
      </CardHeader>

      {showTable && (
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/50 text-muted-foreground font-bold uppercase text-[11px] tracking-wider">
                <th className="text-left py-3.5 px-5 font-bold">Metric / Financial Line</th>
                <th className="text-left py-3.5 px-5 font-bold hidden md:table-cell">Source</th>
                <th className="text-left py-3.5 px-5 font-bold">Classification</th>
                <th className="text-right py-3.5 px-5 font-bold">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-medium">
              {rows.map((row) => {
                const style = CLASSIFICATION_STYLES[row.type] || CLASSIFICATION_STYLES.Cost;
                const isFinalProfit = row.metric.includes('Final Realized Net Profit');
                const isTotalSales = row.metric.includes('Total Sales');
                return (
                  <tr
                    key={row.metric}
                    className={cn(
                      'hover:bg-muted/50 transition-colors',
                      isFinalProfit && 'bg-emerald-500/10 font-bold',
                      isTotalSales && 'bg-primary/10 font-bold'
                    )}
                  >
                    <td className="py-3 px-5 font-bold text-foreground text-xs sm:text-sm">
                      {row.metric}
                    </td>
                    <td className="py-3 px-5 text-foreground text-xs hidden md:table-cell font-medium">
                      {row.source}
                    </td>
                    <td className="py-3 px-5">
                      <Badge
                        variant="outline"
                        className={cn('text-[11px] font-bold border px-2.5 py-0.5', style.bg, style.text, style.border)}
                      >
                        {row.type}
                      </Badge>
                    </td>
                    <td className="py-3 px-5 text-right font-black text-xs sm:text-sm md:text-base">
                      <span
                        className={cn(
                          row.amount < 0
                            ? 'text-rose-600 font-black'
                            : row.amount > 0 && (row.type === 'Revenue' || row.type === 'Settlement' || row.type === 'Profit')
                            ? 'text-emerald-600 font-black'
                            : 'text-foreground'
                        )}
                      >
                        {formatINRWithDecimals(row.amount)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
      )}
    </Card>
  );
}
