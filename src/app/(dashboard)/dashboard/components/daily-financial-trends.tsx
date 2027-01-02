'use client';

import { FilterSelect } from "@/components/ui/filter-select";

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINRWithDecimals, formatINR } from '@/lib/format';
import {
  ComposedChart,
  Area,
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
import { DashboardNumber, useDashboardReducedMotion } from './dashboard-motion';

interface DailyFinancialTrendsProps {
  dailyTrends: DailyTrendMetric[];
  loading: boolean;
  periodLabel: string;
}

const SERIES = [
  { key: 'all', label: 'All', dot: null },
  { key: 'revenue', label: 'Revenue', dot: 'var(--rehanza-chart)' },
  { key: 'settlement', label: 'Settlement', dot: '#111111' },
  { key: 'profit', label: 'Order-level profit before ads/fees', dot: '#10b981' },
] as const;

type SeriesKey = (typeof SERIES)[number]['key'];

const RANGES = [
  { key: '24h', label: 'Latest Day', days: 1 },
  { key: '7d', label: '7D', days: 7 },
  { key: '30d', label: '30D', days: 30 },
  { key: '90d', label: 'Last 90 Days', days: 90 },
] as const;
type RangeKey = (typeof RANGES)[number]['key'];

/**
 * Reference "Total Income" chart card: title + subtitle, legend dots,
 * smooth wave (area) lines — Revenue brand green, Settlement black, Profit green.
 * Not stacked: daily settlement (SUM(payment)) is far smaller than daily
 * revenue (SUM(supplier price) over all orders incl. returns/RTO), so each
 * series keeps its own wave on the shared scale with a light gradient fill.
 */
export function DailyFinancialTrends({
  dailyTrends,
  loading,
  periodLabel,
}: DailyFinancialTrendsProps) {
  const reducedMotion = useDashboardReducedMotion();
  const [activeSeries, setActiveSeries] = useState<SeriesKey>('all');
  const [activeRange, setActiveRange] = useState<RangeKey>('30d');

  // Range filter: latest available data date se peeche (data daily hai,
  // reconciliation import par based — aaj ka data na ho to latest din hi
  // 24H hai, label me exact dates dikhti hain, jhootha data nahi).
  const { filtered, rangeLabel } = useMemo(() => {
    const sorted = [...dailyTrends].sort((a, b) => a.date.localeCompare(b.date));
    const active = sorted.filter((d) => (d.revenue || 0) !== 0 || (d.settlement || 0) !== 0 || (d.profit || 0) !== 0);
    if (active.length === 0) return { filtered: [] as DailyTrendMetric[], rangeLabel: 'No data' };
    const latest = new Date(active[active.length - 1].date + 'T00:00:00');
    const days = RANGES.find((r) => r.key === activeRange)?.days ?? 0;
    let rows = active;
    if (days > 0) {
      const from = new Date(latest);
      from.setDate(latest.getDate() - (days - 1));
      rows = active.filter((d) => new Date(d.date + 'T00:00:00') >= from);
    }
    // Fill missing calendar days with zero so gaps are visible, not hidden.
    if (rows.length > 0) {
      const byDate = new Map(rows.map((d) => [d.date, d]));
      const filled: DailyTrendMetric[] = [];
      const cursor = new Date(rows[0].date + 'T00:00:00');
      const end = new Date(rows[rows.length - 1].date + 'T00:00:00');
      while (cursor <= end) {
        const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
        filled.push(byDate.get(key) || ({ date: key, orders: 0, revenue: 0, settlement: 0, profit: 0, returns: 0, rto: 0, delivered: 0 } as DailyTrendMetric));
        cursor.setDate(cursor.getDate() + 1);
      }
      rows = filled;
    }
    const fmtD = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    const label = rows.length === 1
      ? fmtD(rows[0].date)
      : `${fmtD(rows[0].date)} – ${fmtD(rows[rows.length - 1].date)}`;
    return { filtered: rows, rangeLabel: label };
  }, [dailyTrends, activeRange]);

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

  const chartData = filtered.map((d) => ({
    ...d,
    formattedDate: new Date(d.date).toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'short',
    }),
  }));

  const totalRevenue = filtered.reduce((sum, d) => sum + d.revenue, 0);
  const totalSettlement = filtered.reduce((sum, d) => sum + d.settlement, 0);
  const totalProfit = filtered.reduce((sum, d) => sum + d.profit, 0);

  const scopeHref = filtered.length > 0
    ? `/finance?tab=reconciliation&account=all&platform=all&startDate=${filtered[0].date}&endDate=${filtered[filtered.length - 1].date}#order-performance`
    : '/finance?tab=reconciliation&account=all&platform=all#order-performance';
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
              {periodLabel} · {rangeLabel} · Profit is order-level, before ads/fees
            </p>
          </div>
          <Link
            href={scopeHref}
            className="flex shrink-0 items-center gap-1 text-[11px] font-black text-primary transition-colors hover:opacity-80"
          >
            Deep Analytics
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* Legend with period totals */}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-bold text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--rehanza-chart)]" />
            Revenue <span className="font-black text-foreground"><DashboardNumber value={formatINR(totalRevenue)} /></span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#111111] dark:bg-white" />
            Settlement <span className="font-black text-foreground"><DashboardNumber value={formatINR(totalSettlement)} /></span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Order-level profit before ads/fees{' '}
            <span className={cn('font-black', totalProfit >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
              <DashboardNumber value={formatINR(totalProfit)} />
            </span>
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 min-w-0">
          <FilterSelect label="Metric" value={activeSeries} onChange={setActiveSeries}
            options={SERIES.map(s=>({value:s.key,label:s.label}))} />
          <FilterSelect label="Date range" value={activeRange} onChange={setActiveRange}
            options={RANGES.map(r=>({value:r.key,label:r.label}))} />
        </div>

        {/* Chart — smooth wave area lines, animated on render.
            Mobile par explicit height zaruri hai: parent ki height sirf
            min-height/flex se banti thi, ResponsiveContainer height="100%"
            indefinite parent par 0 ho jata tha — graph gayab. Desktop par
            grid row stretch se definite height milti hai, wahan flex-1. */}
        <div className="mt-4 h-[260px] w-full shrink-0 md:h-auto md:min-h-[240px] md:flex-1">
          {chartData.length === 0 ? (
            <div className="flex h-full w-full flex-col items-center justify-center text-center text-xs text-muted-foreground">
              <p className="font-bold">No reconciliation daily activity found for {periodLabel}.</p>
              <p className="mt-1 text-[11px]">
                Upload order and payment exports to populate daily velocity.
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="trendRevenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--rehanza-chart)" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="var(--rehanza-chart)" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="trendSettlement" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#111111" stopOpacity={0.18} />
                    <stop offset="100%" stopColor="#111111" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="trendProfit" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={0.24} />
                    <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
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
                  cursor={{ stroke: 'rgba(8,115,70,0.35)', strokeDasharray: '3 3' }}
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
                                    style={{ backgroundColor: entry.stroke || entry.color }}
                                  />
                                  <span className="font-medium capitalize text-muted-foreground">
                                    {entry.name}:
                                  </span>
                                </div>
                                <span
                                  className={cn(
                                    'font-black',
                                    String(entry.name).startsWith('Order-level profit') && val < 0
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
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke="var(--rehanza-chart)"
                    strokeWidth={2.5}
                    fill="url(#trendRevenue)"
                    dot={false}
                    activeDot={{ r: 4, strokeWidth: 2, stroke: '#ffffff' }}
                    isAnimationActive={!reducedMotion}
                    animationDuration={1100}
                    animationEasing="ease-out"
                  />
                )}
                {showSettlement && (
                  <Area
                    type="monotone"
                    dataKey="settlement"
                    name="Settlement"
                    className="finexy-area-settlement"
                    stroke="#111111"
                    strokeWidth={2.5}
                    fill="url(#trendSettlement)"
                    dot={false}
                    activeDot={{ r: 4, strokeWidth: 2, stroke: '#ffffff' }}
                    isAnimationActive={!reducedMotion}
                    animationDuration={1100}
                    animationEasing="ease-out"
                  />
                )}
                {showProfit && (
                  <Area
                    type="monotone"
                    dataKey="profit"
                    name="Order-level profit before ads/fees"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    fill="url(#trendProfit)"
                    dot={false}
                    activeDot={{ r: 4, strokeWidth: 2, stroke: '#ffffff' }}
                    isAnimationActive={!reducedMotion}
                    animationDuration={1100}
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
