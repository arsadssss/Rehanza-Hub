'use client';

import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINRWithDecimals, formatINR } from '@/lib/format';
import {
  ComposedChart,
  Bar,
  Cell,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import { DailyTrendMetric } from '@/lib/reconciliation/types';
import { TrendingUp, BarChart2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface DailyFinancialTrendsProps {
  dailyTrends: DailyTrendMetric[];
  loading: boolean;
  periodLabel: string;
}

export function DailyFinancialTrends({
  dailyTrends,
  loading,
  periodLabel,
}: DailyFinancialTrendsProps) {
  const [activeSeries, setActiveSeries] = useState<'all' | 'revenue' | 'settlement' | 'profit'>('all');

  if (loading) {
    return (
      <Card className="seller-card relative overflow-hidden p-8 h-full flex flex-col justify-between">
        <div className="flex justify-between items-center">
          <div className="space-y-2">
            <Skeleton className="h-6 w-48 bg-muted" />
            <Skeleton className="h-4 w-72 bg-muted/60" />
          </div>
          <Skeleton className="h-9 w-40 rounded-xl bg-muted" />
        </div>
        <div className="h-[340px] w-full mt-6">
          <Skeleton className="h-full w-full rounded-2xl bg-muted/60" />
        </div>
      </Card>
    );
  }

  // Format data points for readable display
  const chartData = dailyTrends.map((d) => ({
    ...d,
    formattedDate: new Date(d.date).toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'short',
    }),
  }));

  // Totals for top legend summary
  const totalRevenue = dailyTrends.reduce((sum, d) => sum + d.revenue, 0);
  const totalSettlement = dailyTrends.reduce((sum, d) => sum + d.settlement, 0);
  const totalProfit = dailyTrends.reduce((sum, d) => sum + d.profit, 0);
  const maxRevenue = dailyTrends.reduce((max, d) => Math.max(max, d.revenue), 0);

  return (
    <Card className="seller-card relative overflow-hidden h-full">
      <CardHeader className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-6 pb-2 gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
              <BarChart2 className="h-5 w-5" />
            </div>
            <CardTitle className="font-headline text-xl font-black tracking-tight text-foreground">
              Financial Trends
            </CardTitle>
          </div>
        </div>

        {/* Series Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveSeries('all')}
            className={cn(
              'px-3.5 py-1.5 rounded-full text-xs font-black transition-all',
              activeSeries === 'all'
                ? 'seller-btn-gradient'
                : 'bg-muted/60 text-muted-foreground hover:text-foreground'
            )}
          >
            All Metrics
          </button>
          <button
            onClick={() => setActiveSeries('revenue')}
            className={cn(
              'px-3.5 py-1.5 rounded-full text-xs font-black transition-all flex items-center gap-1.5',
              activeSeries === 'revenue'
                ? 'seller-btn-gradient'
                : 'bg-muted/60 text-muted-foreground hover:text-foreground'
            )}
          >
            <div className="h-2 w-2 rounded-full bg-[#ff5a1f]" />
            Revenue
          </button>
          <button
            onClick={() => setActiveSeries('settlement')}
            className={cn(
              'px-3.5 py-1.5 rounded-full text-xs font-black transition-all flex items-center gap-1.5',
              activeSeries === 'settlement'
                ? 'seller-btn-gradient'
                : 'bg-muted/60 text-muted-foreground hover:text-foreground'
            )}
          >
            <div className="h-2 w-2 rounded-full bg-[#111111] dark:bg-white" />
            Settlement
          </button>
          <button
            onClick={() => setActiveSeries('profit')}
            className={cn(
              'px-3.5 py-1.5 rounded-full text-xs font-black transition-all flex items-center gap-1.5',
              activeSeries === 'profit'
                ? 'seller-btn-gradient'
                : 'bg-muted/60 text-muted-foreground hover:text-foreground'
            )}
          >
            <div className="h-2 w-2 rounded-full bg-emerald-500" />
            Profit
          </button>
        </div>
      </CardHeader>

      <CardContent className="p-6 pt-2">
        {/* KPI Mini Summary Row */}
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="rounded-2xl border border-border bg-muted/50 p-3.5">
            <span className="text-[10px] font-black uppercase tracking-wider text-primary">
              Period Revenue
            </span>
            <p className="mt-0.5 text-base font-black text-foreground sm:text-lg">
              {formatINR(totalRevenue)}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-muted/50 p-3.5">
            <span className="text-[10px] font-black uppercase tracking-wider text-foreground">
              Period Settlement
            </span>
            <p className="mt-0.5 text-base font-black text-foreground sm:text-lg">
              {formatINR(totalSettlement)}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-muted/50 p-3.5">
            <span
              className={cn(
                'text-[10px] font-bold uppercase tracking-wider',
                totalProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
              )}
            >
              Period Profit / Loss
            </span>
            <p
              className={cn(
                'text-base sm:text-lg font-black mt-0.5',
                totalProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
              )}
            >
              {formatINR(totalProfit)}
            </p>
          </div>
        </div>

        {/* Chart Canvas */}
        <div className="h-[320px] w-full">
          {chartData.length === 0 ? (
            <div className="flex h-full w-full flex-col items-center justify-center text-xs text-muted-foreground">
              <p className="font-bold">No reconciliation daily activity found for {periodLabel}.</p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Upload order and payment exports to populate daily velocity.
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }} barCategoryGap="28%">
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(120,120,130,0.18)" />
                <XAxis
                  dataKey="formattedDate"
                  tick={{ fontSize: 10, fill: '#8a8a93', fontWeight: 700 }}
                  axisLine={{ stroke: 'rgba(120,120,130,0.25)' }}
                  tickLine={false}
                />
                <YAxis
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

                {(activeSeries === 'all' || activeSeries === 'revenue') && (
                  <Bar
                    dataKey="revenue"
                    name="revenue"
                    fill="#ff5a1f"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={26}
                    isAnimationActive
                    animationDuration={1100}
                    animationEasing="ease-out"
                  >
                    {chartData.map((entry, i) => (
                      <Cell key={i} fill={entry.revenue === maxRevenue && maxRevenue > 0 ? '#111111' : '#ff5a1f'} />
                    ))}
                  </Bar>
                )}

                {(activeSeries === 'all' || activeSeries === 'settlement') && (
                  <Bar
                    dataKey="settlement"
                    name="settlement"
                    fill="#111111"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={26}
                    isAnimationActive
                    animationDuration={1100}
                    animationEasing="ease-out"
                  />
                )}

                {(activeSeries === 'all' || activeSeries === 'profit') && (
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

