'use client';

import React, { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/apiFetch';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINRWithDecimals } from '@/lib/format';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  CartesianGrid,
  ReferenceLine,
  LabelList,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import type { ReconPlatform } from '@/lib/reconciliation/platform';

interface MonthlyProfitChartProps {
  accountId: string;
  platform?: ReconPlatform;
  refreshTrigger?: number;
  onMonthSelect?: (month: string) => void;
}

interface MonthPoint {
  month: string; // YYYY-MM
  label: string; // Jul 2026
  profit: number;
  orders: number;
  settlement: number;
}

/** Last 6 calendar months ending with the current month (IST). */
export function lastSixMonths(): Array<{ month: string; label: string }> {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const out: Array<{ month: string; label: string }> = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - i, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    out.push({
      month: `${y}-${String(m + 1).padStart(2, '0')}`,
      label: `${names[m]} ${y}`,
    });
  }
  return out;
}

export function MonthlyProfitChart({
  accountId,
  platform = 'Meesho',
  refreshTrigger,
  onMonthSelect,
}: MonthlyProfitChartProps) {
  const [data, setData] = useState<MonthPoint[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const fetchSeqRef = useRef(0);

  useEffect(() => {
    if (!accountId) return;
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError(false);
    // One request for all 6 months. The old version fired 6 parallel
    // /financials calls; on Meesho (heaviest data) they were slow
    // enough that the chart stayed on its skeleton and looked missing.
    apiFetch(`/api/reconciliation/monthly-profit?platform=${platform}`, {
      headers: { 'x-account-id': accountId },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('fetch failed');
        const json = await res.json();
        return (json.months || []) as MonthPoint[];
      })
      .then((points) => {
        if (seq !== fetchSeqRef.current) return;
        setData(points);
        setLoading(false);
      })
      .catch(() => {
        if (seq !== fetchSeqRef.current) return;
        setError(true);
        setLoading(false);
      });
  }, [accountId, platform, refreshTrigger]);

  // Header stays visible in every state so the chart section is never
  // missing from the page while data loads or if a fetch fails.
  const header = (totalProfit: number | null) => (
    <CardHeader className="pb-3 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div>
        <CardTitle className="text-base font-semibold text-foreground">
          Monthly Profit / Loss
        </CardTitle>
        <p className="text-sm text-muted-foreground mt-0.5">
          {platform} net profit by order month. Green is profit, red is loss. Tap a month to view it.
        </p>
      </div>
      <div className="flex items-center gap-4 text-xs font-bold">
        <span className="flex items-center gap-1.5 text-foreground">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-emerald-500/30" /> Profit
        </span>
        <span className="flex items-center gap-1.5 text-foreground">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-rose-500/30" /> Loss
        </span>
        {totalProfit !== null && (
          <span className={totalProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
            6 Months: {formatINRWithDecimals(totalProfit)}
          </span>
        )}
      </div>
    </CardHeader>
  );

  if (loading || (!data && !error)) {
    return (
      <Card className="bg-card border-border rounded-[1.5rem] overflow-hidden shadow-sm">
        {header(null)}
        <CardContent className="p-4 sm:p-6">
          <Skeleton className="h-[280px] w-full bg-muted/50" />
        </CardContent>
      </Card>
    );
  }

  if (error || !data) {
    return (
      <Card className="bg-card border-border rounded-[1.5rem] overflow-hidden shadow-sm">
        {header(null)}
        <CardContent className="p-4 sm:p-6">
          <div className="flex items-center gap-3 py-6">
            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary flex-shrink-0">
              <BarChart3 className="h-5 w-5" />
            </div>
            <p className="text-sm text-muted-foreground">
              Monthly {platform} profit could not be loaded. Please refresh the page.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const totalProfit = data.reduce((sum, d) => sum + d.profit, 0);
  const isEmpty = data.every((d) => d.orders === 0 && d.profit === 0);

  return (
    <Card className="bg-card border-border rounded-[1.5rem] overflow-hidden shadow-sm">
      {header(totalProfit)}

      <CardContent className="p-4 sm:p-6">
        {isEmpty ? (
          <div className="flex items-center gap-3 py-6">
            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary flex-shrink-0">
              <BarChart3 className="h-5 w-5" />
            </div>
            <p className="text-sm text-muted-foreground">
              No monthly {platform} data yet. Upload Orders, Payments and Ads files to see profit and loss by month.
            </p>
          </div>
        ) : (
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 20, right: 15, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(17,17,17,0.06)" />
                <ReferenceLine y={0} stroke="rgba(17,17,17,0.25)" strokeWidth={1.5} />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  interval={0}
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
                      const point = payload[0].payload as MonthPoint;
                      return (
                        <div className="bg-card text-foreground p-3 rounded-xl border border-border text-xs shadow-xl space-y-1">
                          <p className="font-bold text-foreground text-xs">{point.label}</p>
                          <p
                            className="font-black text-sm"
                            style={{ color: point.profit >= 0 ? '#10B981' : '#E11D48' }}
                          >
                            {point.profit >= 0 ? 'Profit ' : 'Loss '}
                            {formatINRWithDecimals(point.profit)}
                          </p>
                          <p className="text-[11px] text-muted-foreground font-medium">
                            Orders: {point.orders} · Settlement: {formatINRWithDecimals(point.settlement)}
                          </p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar
                  isAnimationActive
                  animationDuration={1100}
                  animationEasing="ease-out"
                  dataKey="profit"
                  radius={[4, 4, 4, 4]}
                  onClick={(point: any) => {
                    const month = point?.payload?.month || point?.month;
                    if (month && onMonthSelect) onMonthSelect(month);
                  }}
                  className={onMonthSelect ? 'cursor-pointer' : undefined}
                >
                  {data.map((entry) => (
                    <Cell
                      key={entry.month}
                      fill={entry.profit >= 0 ? '#10B981' : '#E11D48'}
                    />
                  ))}
                  <LabelList
                    dataKey="profit"
                    position="top"
                    formatter={(val: any) => `₹${Math.round(Number(val) / 1000)}k`}
                    style={{ fill: '#71717a', fontSize: 11, fontWeight: 700 }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
