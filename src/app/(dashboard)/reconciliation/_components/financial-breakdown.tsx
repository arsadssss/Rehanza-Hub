'use client';

import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ShowHideToggle } from './show-hide-toggle';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINRWithDecimals } from '@/lib/format';
import {
  Boxes,
  Package,
  Truck,
  RotateCcw,
  Zap,
  ShieldAlert,
  Award,
  Receipt,
  Layers,
  Scale,
  Percent,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { FinancialCostMetrics } from '@/lib/reconciliation/types';

interface FinancialBreakdownProps {
  platform?: string;
  costs: FinancialCostMetrics | null;
  gstRate: number;
  gstInputAmount: number;
  orderLevelWorkingSheetProfit: number;
  a24NetCashflow: number;
  finalPayoutNetProfit: number;
  loading: boolean;
}

export function FinancialBreakdown({
  platform = 'Meesho',
  costs,
  gstRate,
  gstInputAmount,
  orderLevelWorkingSheetProfit,
  loading,
}: FinancialBreakdownProps) {
  const [showTable, setShowTable] = useState(false);
  if (loading || !costs) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="bg-card border border-border p-5 rounded-[1.5rem] space-y-3"
          >
            <Skeleton className="h-5 w-28 bg-muted/50" />
            <Skeleton className="h-8 w-20 bg-muted/50" />
            <Skeleton className="h-4 w-full bg-muted/50" />
          </div>
        ))}
      </div>
    );
  }

  // Cost Groups matching Section 8
  const costCategories = [
    {
      group: 'Product & Fulfillment Costs',
      items: [
        {
          name: 'Purchase Cost (COGS)',
          value: costs.purchaseCost,
          desc: 'Quantity × SKU unit cost price',
          icon: Boxes,
          isExpense: true,
        },
        {
          name: 'Packaging Cost',
          value: costs.packagingCost,
          desc: 'Per-order packaging fee',
          icon: Package,
          isExpense: true,
        },
        {
          name: 'Working Sheet Profit',
          value: orderLevelWorkingSheetProfit,
          desc: 'Order-level (Payment - Cost - Packing)',
          icon: Layers,
          isExpense: orderLevelWorkingSheetProfit < 0,
          highlight: true,
        },
      ],
    },
    {
      group: 'Logistics & Reverse Fees',
      items: [
        {
          name: 'Shipping Cost (Forward)',
          value: costs.shippingCost,
          desc: 'Shipping charge incl. GST (Col AD)',
          icon: Truck,
          isExpense: costs.shippingCost < 0,
        },
        {
          name: 'Return Shipping Cost',
          value: costs.returnShippingCost,
          desc: 'Return transit fee incl. GST (Col AB)',
          icon: RotateCcw,
          isExpense: costs.returnShippingCost < 0,
        },
        {
          name: 'Return Filing Charge',
          value: costs.returnFilingCharge ? -Math.abs(costs.returnFilingCharge) : 0,
          desc: costs.returnFilingMonths
            ? `Monthly rate x ${costs.returnFilingMonths} month${costs.returnFilingMonths === 1 ? '' : 's'} in period (prorated by calendar month; charged even in a fee-only period with no orders)`
            : 'Return administrative fee',
          icon: Scale,
          isExpense: true,
        },
        ...(costs.nonOrderSettlement
          ? [
              {
                name: 'Non-Order Settlement',
                value: costs.nonOrderSettlement,
                desc:
                  platform === 'Amazon'
                    ? 'Service fee rows (no order), in settlement'
                    : platform === 'Myntra'
                    ? 'NOD rows (no order), in settlement'
                    : 'Non-order charges/credits, in settlement',
                icon: Scale,
                isExpense: costs.nonOrderSettlement < 0,
              },
            ]
          : []),
      ],
    },
    {
      group: 'Marketplace Fees & Marketing',
      items: [
        {
          name: platform === 'Meesho' ? 'RM Ads Cost' : 'Ads Cost',
          value: costs.adsCost,
          desc: platform === 'Meesho' ? 'Total campaign ad spend + GST (RM Ads Col H)' : 'Total campaign ad spend incl. GST',
          icon: Zap,
          isExpense: true,
        },
        {
          name: 'Fixed Platform Fee',
          value: costs.fixedFee,
          desc: platform === 'Meesho' ? 'Meesho fixed fee (Upload Payments Col Z)' : `${platform} fixed fee`,
          icon: Receipt,
          isExpense: costs.fixedFee < 0,
        },
        {
          name: `${platform} Commission`,
          value: costs.meeshoCommission,
          desc: 'Platform sales commission (Col W)',
          icon: Percent,
          isExpense: costs.meeshoCommission < 0,
        },
        {
          name: 'Warehousing Fee',
          value: costs.warehousingFee,
          desc: 'Storage charge (Col AA)',
          icon: Boxes,
          isExpense: costs.warehousingFee < 0,
        },
      ],
    },
    {
      group: 'Taxes, Claims & Recoveries',
      items: [
        {
          name: 'TCS (Tax Collected at Source)',
          value: costs.tcs,
          desc: 'Creditable tax deducted (Col AI)',
          icon: Receipt,
          isExpense: costs.tcs < 0,
        },
        {
          name: 'TDS (Section 194-O)',
          value: costs.tds,
          desc: 'Creditable withholding tax (Col AK)',
          icon: Receipt,
          isExpense: costs.tds < 0,
        },
        {
          name: 'Recovery Fees',
          value: costs.recoveryFees,
          desc: costs.recoveryReason || 'Return Assurance / Penalties (Col AN)',
          icon: ShieldAlert,
          isExpense: true,
        },
        {
          name: 'Claims & Compensation',
          value: costs.claims,
          desc: costs.claimReason || 'Settled lost/damaged claims (Col AM)',
          icon: Award,
          isExpense: false,
        },
      ],
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold tracking-tight text-foreground">
            Financial Cost & Fee Breakdown
          </h3>
          <p className="text-sm text-muted-foreground mt-0.5">
            Detailed itemization of direct costs, logistics, marketplace fees, and tax withholdings
          </p>
        </div>
        <ShowHideToggle open={showTable} onToggle={() => setShowTable((v) => !v)} label="Financial Cost and Fee Breakdown" />
      </div>

      {showTable && (
      <>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {costCategories.map((cat) => (
          <Card
            key={cat.group}
            className="bg-card border-border rounded-[1.5rem] overflow-hidden flex flex-col justify-between shadow-sm"
          >
            <CardHeader className="pb-3 border-b border-border">
              <CardTitle className="text-xs font-black uppercase tracking-wider text-primary">
                {cat.group}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3 flex-1">
              {cat.items.map((item) => {
                const Icon = item.icon;
                const isNegative = item.value < 0;
                return (
                  <div
                    key={item.name}
                    className={cn(
                      'p-3 rounded-xl transition-all border',
                      item.highlight
                        ? 'bg-primary/10 border-primary/30'
                        : 'bg-card border-border hover:border-foreground/20'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 truncate">
                        <Icon className="h-4 w-4 text-primary flex-shrink-0" />
                        <span className="text-xs sm:text-sm font-bold text-foreground truncate">
                          {item.name}
                        </span>
                      </div>
                      <span
                        className={cn(
                          'text-xs sm:text-sm font-black',
                          isNegative
                            ? 'text-rose-600'
                            : item.value > 0
                            ? 'text-emerald-600'
                            : 'text-foreground'
                        )}
                      >
                        {formatINRWithDecimals(item.value)}
                      </span>
                    </div>
                    <p className="text-[11px] text-foreground font-medium mt-1 truncate">
                      {item.desc}
                    </p>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Tax & GST Info Banner */}
      <div className="p-4 rounded-[1.5rem] bg-card border border-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs shadow-sm">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center text-primary flex-shrink-0">
            <Percent className="h-4 w-4" />
          </div>
          <div>
            <p className="font-bold text-foreground text-xs sm:text-sm">
              Configured GST Rate: {(gstRate * 100).toFixed(0)}%
            </p>
            <p className="text-xs text-foreground font-medium">
              Total Sales GST Input Calculation: <strong className="text-foreground font-bold">{formatINRWithDecimals(gstInputAmount)}</strong>
            </p>
          </div>
        </div>
        <div className="text-right w-full sm:w-auto">
          <Badge
            variant="outline"
            className="border-border bg-muted/50 text-foreground text-[11px] font-bold px-3 py-1"
          >
            Statutory Input Credit
          </Badge>
        </div>
      </div>
      </>
      )}
    </div>
  );
}
