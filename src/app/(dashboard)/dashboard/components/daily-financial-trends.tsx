'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINRWithDecimals, formatINR } from '@/lib/format';
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { DailyTrendMetric } from '@/lib/reconciliation/types';
import { ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/utils';

interface DailyFinancialTrendsProps {
  dailyTrends: DailyTrendMetric[];
  loading: boolean;
  periodLabel: string;
}

const SERIES = [
  { key: 'all', label: 'All', dot: null },
  { key: 'revenue', label: 'Revenue', dot: '#ff5a1f' },
  { key: 'settlement', label: 'Settlement', dot: '#111111' },
  { key: 'profit', label: 'Profit', dot: '#10b981' },
] as const;

type SeriesKey = (typeof SERIES)[number]['key'];

/**
 * Reference "Total Income" chart card: title + subtitle, legend dots,
 * orange/black grouped bars growing on render, profit line.
 * Grouped (not stacked): daily settlement (SUM(payment)) is far smaller than
 * daily revenue (SUM(supplier price) over all orders incl. returns/RTO), so as
 * the bottom stack segment it collapsed to a sliver hidden under the orange
 * bar/axis. Side-by-side bars on the shared scale keep both series visible;
 * minPointSize gives any non-zero day a minimum 4px bar.
 */
export function DailyFinancialTrends({
  dailyTrends,
  loading,
  periodLabel,
}: DailyFinancialTrendsProps) {
  const [activeSeries, setActiveSeries] = useState<SeriesKey>('all');

  if (loading) {
    return (
      <Card className="relative h-full overflow-hidden p-6">
        <div className="space-y-2">
          <Skeleton className="h-6 w-40 bg-muted" />
          <Skeleton className="h-4 w-56 bg-muted/60" />
        </div>
        <div className="mt-6 h-[264px] w-full">
          <Skeleton className="h-full w-full rounded-2xl bg-muted/60" />
        </div>
      </Card>
    );
  }

  const chartData = dailyTrends.map((d) => ({
    ...d,
    formattedDate: new Date(d.date).toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'short',
    }),
  }));

  const totalRevenue = dailyTrends.reduce((sum, d) => sum + d.revenue, 0);
  const totalSettlement = dailyTrends.reduce((sum, d) => sum + d.settlement, 0);
  const totalProfit = dailyTrends.reduce((sum, d) => sum + d.profit, 0);

  const showRevenue = activeSeries === 'all' || activeSeries === 'revenue';
  const showSettlement = activeSeries === 'all' || activeSeries === 'settlement';
  const showProfit = activeSeries === 'all' || activeSeries === 'profit';

  return (
    <Card className="relative h-full overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_16px_40px_rgba(16,16,16,0.10)]">
      <CardContent className="flex h-full flex-col p-6">
        {/* Title + legend (reference Total Income card) */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-headline text-lg font-black tracking-tight text-foreground">
              Financial Trends
            </h3>
            <p className="mt-0.5 text-xs font-medium text-muted-foreground">
              View your income in a certain period of time
            </p>
          </div>
          <Link
            href="/finance?tab=reconciliation#order-performance"
            className="flex shrink-0 items-center gap-1 text-[11px] font-black text-primary transition-colors hover:opacity-80"
          >
            Deep Analytics
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* Legend with period totals */}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-bold text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#ff5a1f]" />
            Revenue <span className="font-black text-foreground">{formatINR(totalRevenue)}</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#111111] dark:bg-white" />
            Settlement <span className="font-black text-foreground">{formatINR(totalSettlement)}</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Profit{' '}
            <span className={cn('font-black', totalProfit >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
              {formatINR(totalProfit)}
            </span>
          </span>
        </div>

        {/* Series filter pills (small, reference-clean; scrolls on mobile) */}
        <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {SERIES.map((s) => (
            <button
              key={s.key}
              onClick={() => setActiveSeries(s.key)}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-black transition-all',
                activeSeries === s.key
                  ? 'bg-[#111111] text-white'
                  : 'bg-muted/60 text-muted-foreground hover:text-foreground'
              )}
            >
              {s.dot && <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: s.dot }} />}
              {s.label}
            </button>
          ))}
          <span className="ml-auto shrink-0 whitespace-nowrap pl-2 text-[11px] font-semibold text-muted-foreground">{periodLabel}</span>
        </div>

        {/* Chart — orange/black grouped bars, animated grow on render */}
        <div className="mt-4 min-h-[240px] w-full flex-1">
          {chartData.length === 0 ? (
            <div className="flex h-full w-full flex-col items-center justify-center text-center text-xs text-muted-foreground">
              <p className="font-bold">No reconciliation daily activity found for {periodLabel}.</p>
              <p className="mt-1 text-[11px]">
                Upload order and payment exports to populate daily velocity.
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="25%" barGap={2}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(120,120,130,0.16)" />
                <XAxis
                  dataKey="formattedDate"
                  tick={{ fontSize: 10, fill: '#8a8a93', fontWeight: 700 }}
                  axisLine={{ stroke: 'rgba(120,120,130,0.25)' }}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  width={42}
                  tick={{ fontSize: 10, fill: '#8a8a93', fontWeight: 700 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(val) => `₹${Math.round(val / 1000)}k`}
                />
                <ReferenceLine y={0} stroke="rgba(120,120,130,0.35)" strokeDasharray="3 3" />
                <Tooltip
                  cursor={{ fill: 'rgba(255,90,31,0.06)' }}
                  content={({ active, payload, label }) => {
                    if (active && payload && payload.length) {
                      return (
                        <div className="min-w-[180px] space-y-1.5 rounded-2xl border border-border bg-card p-3.5 text-xs shadow-[0_16px_40px_rgba(16,16,16,0.14)]">
                          <p className="border-b border-border pb-1 font-headline font-black text-foreground">
                            {label}
                          </p>
                          {payload.map((entry: any, i: number) => {
                            const val = Number(entry.value || 0);
                            return (
                              <div key={i} className="flex items-center justify-between gap-4">
                                <div className="flex items-center gap-1.5">
                                  <div
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: entry.color || entry.fill }}
                                  />
                                  <span className="font-medium capitalize text-muted-foreground">
                                    {entry.name}:
                                  </span>
                                </div>
                                <span
                                  className={cn(
                                    'font-black',
                                    entry.name === 'profit' && val < 0
                                      ? 'text-rose-600'
                                      : 'text-foreground'
                                  )}
                                >
                                  {formatINRWithDecimals(val)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    }
                    return null;
                  }}
                />

                {showRevenue && (
                  <Bar
                    dataKey="revenue"
                    name="revenue"
                    fill="#ff5a1f"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={22}
                    minPointSize={(value) => (value ? 4 : 0)}
                    isAnimationActive
                    animationDuration={1100}
                    animationEasing="ease-out"
                  />
                )}
                {showSettlement && (
                  <Bar
                    dataKey="settlement"
                    name="settlement"
                    className="finexy-bar-settlement"
                    fill="#111111"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={22}
                    minPointSize={(value) => (value ? 4 : 0)}
                    isAnimationActive
                    animationDuration={1100}
                    animationEasing="ease-out"
                  />
                )}
                {showProfit && (
                  <Line
                    type="monotone"
                    dataKey="profit"
                    name="profit"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    dot={false}
                    isAnimationActive
                    animationDuration={1200}
                    animationEasing="ease-out"
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
