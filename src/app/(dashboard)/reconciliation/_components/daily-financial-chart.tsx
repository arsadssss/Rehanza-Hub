'use client';

import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINRWithDecimals } from '@/lib/format';
import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import { TrendingUp, Calendar, DollarSign } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DailyFinancialMetric } from '@/lib/reconciliation/types';

interface DailyFinancialChartProps {
  dailyTrends: DailyFinancialMetric[] | null;
  loading: boolean;
}

export function DailyFinancialChart({ dailyTrends, loading }: DailyFinancialChartProps) {
  const [activeMetric, setActiveMetric] = useState<'revenue' | 'profit'>('revenue');

  if (loading || !dailyTrends) {
    return (
      <Card className="bg-card border-border rounded-[1.5rem] overflow-hidden p-6 space-y-4 shadow-sm">
        <Skeleton className="h-6 w-48 bg-muted/50" />
        <Skeleton className="h-64 w-full bg-muted/50" />
      </Card>
    );
  }

  if (dailyTrends.length === 0) {
    return (
      <Card className="bg-card border-border rounded-[1.5rem] p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
            <Calendar className="h-5 w-5" />
          </div>
          <div>
            <h4 className="text-sm font-black text-foreground">Daily Financial Trends</h4>
            <p className="text-sm text-muted-foreground mt-0.5">
              No daily transaction trends recorded for this period.
            </p>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="bg-card border-border rounded-[1.5rem] overflow-hidden shadow-sm">
      <CardHeader className="pb-3 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-primary" />
            <span>Daily Financial Trends</span>
          </CardTitle>
          <p className="text-sm text-muted-foreground mt-0.5">
            Daily distribution of order revenue and net realized profit over time
          </p>
        </div>

        {/* View Toggle */}
        <div className="inline-flex rounded-full p-1 bg-muted self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveMetric('revenue')}
            className={cn(
              'px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5',
              activeMetric === 'revenue'
                ? 'bg-foreground text-background shadow-sm'
                : 'text-muted-foreground hover:text-foreground hover:bg-card'
            )}
          >
            <DollarSign className="h-3.5 w-3.5" />
            <span>Daily Revenue</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveMetric('profit')}
            className={cn(
              'px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5',
              activeMetric === 'profit'
                ? 'bg-foreground text-background shadow-sm'
                : 'text-muted-foreground hover:text-foreground hover:bg-card'
            )}
          >
            <TrendingUp className="h-3.5 w-3.5" />
            <span>Daily Profit / Loss</span>
          </button>
        </div>
      </CardHeader>

      <CardContent className="p-4 sm:p-6">
        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            {activeMetric === 'revenue' ? (
              <AreaChart
                data={dailyTrends}
                margin={{ top: 15, right: 15, left: 15, bottom: 25 }}
              >
                <defs>
                  <linearGradient id="revenueGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--rehanza-chart)" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="var(--rehanza-chart)" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(17,17,17,0.06)" />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  interval={Math.ceil(dailyTrends.length / 10)}
                  angle={-25}
                  textAnchor="end"
                  height={40}
                  tick={{ fill: '#71717a', fontSize: 11, fontWeight: 600 }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(val) => `₹${Math.round(val / 1000)}k`}
                  tick={{ fill: '#71717a', fontSize: 11, fontWeight: 600 }}
                />
                <Tooltip
                  cursor={{ stroke: 'rgba(17,17,17,0.12)' }}
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload as DailyFinancialMetric;
                      return (
                        <div className="bg-card text-foreground p-3 rounded-xl border border-border text-xs shadow-xl space-y-1">
                          <p className="font-bold text-foreground text-xs">{data.date}</p>
                          <p className="text-foreground">
                            Orders: <span className="font-bold text-foreground">{data.orders.toLocaleString('en-IN')}</span>
                          </p>
                          <p className="text-foreground">
                            Revenue: <span className="font-black text-primary">{formatINRWithDecimals(data.revenue)}</span>
                          </p>
                          <p className="text-foreground">
                            Profit: <span className={cn('font-black', data.profit >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
                              {formatINRWithDecimals(data.profit)}
                            </span>
                          </p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Area isAnimationActive animationDuration={1100} animationEasing="ease-out"
                  type="monotone"
                  dataKey="revenue"
                  stroke="var(--rehanza-chart)"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#revenueGrad)"
                />
              </AreaChart>
            ) : (
              <BarChart
                data={dailyTrends}
                margin={{ top: 15, right: 15, left: 15, bottom: 25 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(17,17,17,0.06)" />
                <ReferenceLine y={0} stroke="rgba(17,17,17,0.25)" strokeWidth={1.5} />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  interval={Math.ceil(dailyTrends.length / 10)}
                  angle={-25}
                  textAnchor="end"
                  height={40}
                  tick={{ fill: '#71717a', fontSize: 11, fontWeight: 600 }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(val) => `₹${Math.round(val / 1000)}k`}
                  tick={{ fill: '#71717a', fontSize: 11, fontWeight: 600 }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(17,17,17,0.05)' }}
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload as DailyFinancialMetric;
                      return (
                        <div className="bg-card text-foreground p-3 rounded-xl border border-border text-xs shadow-xl space-y-1">
                          <p className="font-bold text-foreground text-xs">{data.date}</p>
                          <p className="text-foreground">
                            Orders: <span className="font-bold text-foreground">{data.orders.toLocaleString('en-IN')}</span>
                          </p>
                          <p className="text-foreground">
                            Profit: <span className={cn('font-black', data.profit >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
                              {formatINRWithDecimals(data.profit)}
                            </span>
                          </p>
                          <p className="text-foreground">
                            Revenue: <span className="font-black text-primary">{formatINRWithDecimals(data.revenue)}</span>
                          </p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar isAnimationActive animationDuration={1100} animationEasing="ease-out" dataKey="profit" radius={[4, 4, 4, 4]}>
                  {dailyTrends.map((entry, index) => (
                    <Cell
                      key={`daily-profit-${index}`}
                      fill={entry.profit >= 0 ? '#10B981' : '#F43F5E'}
                    />
                  ))}
                </Bar>
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

