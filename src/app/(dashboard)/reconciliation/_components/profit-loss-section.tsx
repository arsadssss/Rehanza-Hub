'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '@/lib/apiFetch';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatINRWithDecimals } from '@/lib/format';
import { RECON_PLATFORMS, type ReconPlatform } from '@/lib/reconciliation/platform';
import { BarChart3 } from 'lucide-react';

interface MonthPoint {
  month: string; // YYYY-MM
  label: string; // Jul 2026
  orders: number;
  settlement: number;
  ads: number;
  profit: number;
}

interface BreakdownEntry {
  accountId: string;
  platform: ReconPlatform;
  months: MonthPoint[];
}

interface ProfitLossSectionProps {
  accounts: { id: string; name: string }[];
  refreshTrigger?: number;
}

type PlatformFilter = 'All' | ReconPlatform;
type AccountFilter = 'Both' | string; // account id
type MonthFilter = 'All' | string; // YYYY-MM

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function accountPillLabel(name: string): string {
  const clean = name.trim().toLowerCase();
  if (clean === 'rehanza') return 'Rehanza Shop';
  if (clean.includes('lifestyle')) return 'Lifestyle';
  return name;
}

function FilterPills<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="flex flex-wrap items-center gap-1 rounded-full border border-border bg-card p-1 shadow-sm"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            'h-7 px-3 rounded-full text-xs font-semibold transition-all',
            option.value === value
              ? 'bg-foreground text-background'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Clear Profit & Loss section at the top of Finance > Reconciliation.
 * One monthly-profit request (All platforms, both accounts) returns the
 * per account + platform breakdown; the three filters — platform,
 * account and month — then combine locally, so every combination is
 * instant and the numbers always match the reconciliation engine.
 */
export function ProfitLossSection({ accounts, refreshTrigger }: ProfitLossSectionProps) {
  const [breakdown, setBreakdown] = useState<BreakdownEntry[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('All');
  const [accountFilter, setAccountFilter] = useState<AccountFilter>('Both');
  const [monthFilter, setMonthFilter] = useState<MonthFilter>('All');
  const fetchSeqRef = useRef(0);

  const accountIdsKey = accounts.map((a) => a.id).join(',');

  useEffect(() => {
    if (!accountIdsKey) return;
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError(false);
    apiFetch(`/api/reconciliation/monthly-profit?platform=All&accounts=${accountIdsKey}`, {
      headers: { 'x-account-id': accountIdsKey.split(',')[0] },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('fetch failed');
        const json = await res.json();
        return (json.breakdown || []) as BreakdownEntry[];
      })
      .then((entries) => {
        if (seq !== fetchSeqRef.current) return;
        setBreakdown(entries);
        setLoading(false);
      })
      .catch(() => {
        if (seq !== fetchSeqRef.current) return;
        setError(true);
        setLoading(false);
      });
  }, [accountIdsKey, refreshTrigger]);

  // Month-wise rows for the selected platform + account combination.
  const rows = useMemo<MonthPoint[]>(() => {
    if (!breakdown || breakdown.length === 0) return [];
    const selected = breakdown.filter(
      (entry) =>
        (platformFilter === 'All' || entry.platform === platformFilter) &&
        (accountFilter === 'Both' || entry.accountId === accountFilter)
    );
    if (selected.length === 0) return [];
    return selected[0].months.map((base, i) => ({
      month: base.month,
      label: base.label,
      orders: selected.reduce((sum, entry) => sum + entry.months[i].orders, 0),
      settlement: round2(selected.reduce((sum, entry) => sum + entry.months[i].settlement, 0)),
      ads: round2(selected.reduce((sum, entry) => sum + entry.months[i].ads, 0)),
      profit: round2(selected.reduce((sum, entry) => sum + entry.months[i].profit, 0)),
    }));
  }, [breakdown, platformFilter, accountFilter]);

  const visibleRows = monthFilter === 'All' ? rows : rows.filter((r) => r.month === monthFilter);

  const total = useMemo(
    () => ({
      orders: visibleRows.reduce((sum, r) => sum + r.orders, 0),
      settlement: round2(visibleRows.reduce((sum, r) => sum + r.settlement, 0)),
      ads: round2(visibleRows.reduce((sum, r) => sum + r.ads, 0)),
      profit: round2(visibleRows.reduce((sum, r) => sum + r.profit, 0)),
    }),
    [visibleRows]
  );

  const maxAbsProfit = Math.max(1, ...rows.map((r) => Math.abs(r.profit)));
  const isEmpty = rows.length > 0 && rows.every((r) => r.orders === 0 && r.profit === 0);

  const selectionLabel = [
    platformFilter === 'All' ? 'All Platforms' : platformFilter,
    accountFilter === 'Both'
      ? 'Both Accounts'
      : accountPillLabel(accounts.find((a) => a.id === accountFilter)?.name || ''),
    monthFilter === 'All'
      ? 'All Months'
      : rows.find((r) => r.month === monthFilter)?.label || '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Card className="bg-card border-border rounded-[1.5rem] overflow-hidden shadow-sm">
      <CardHeader className="pb-3 border-b border-border space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base font-semibold text-foreground">
              Profit &amp; Loss
            </CardTitle>
            <p className="text-sm text-muted-foreground mt-0.5">
              Month-wise profit and loss by order month. Green is profit, red is loss.
              Recent orders may settle next month.
            </p>
          </div>
          {!loading && !error && rows.length > 0 && (
            <div className="text-left sm:text-right">
              <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                {selectionLabel}
              </p>
              <p
                className={cn(
                  'text-lg font-black font-headline tracking-tight leading-tight',
                  total.profit > 0
                    ? 'text-emerald-600'
                    : total.profit < 0
                    ? 'text-rose-600'
                    : 'text-foreground'
                )}
              >
                {total.profit > 0 ? 'Profit ' : total.profit < 0 ? 'Loss ' : ''}
                {formatINRWithDecimals(total.profit)}
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <FilterPills<PlatformFilter>
            ariaLabel="Platform filter"
            value={platformFilter}
            onChange={setPlatformFilter}
            options={[
              { value: 'All', label: 'All Platforms' },
              ...RECON_PLATFORMS.map((p) => ({ value: p as PlatformFilter, label: p })),
            ]}
          />
          <FilterPills<AccountFilter>
            ariaLabel="Account filter"
            value={accountFilter}
            onChange={setAccountFilter}
            options={[
              { value: 'Both', label: 'Both Accounts' },
              ...accounts.map((a) => ({ value: a.id, label: accountPillLabel(a.name) })),
            ]}
          />
          <FilterPills<MonthFilter>
            ariaLabel="Month filter"
            value={monthFilter}
            onChange={setMonthFilter}
            options={[
              { value: 'All', label: 'All Months' },
              ...rows.map((r) => ({ value: r.month, label: r.label })),
            ]}
          />
        </div>
      </CardHeader>

      <CardContent className="p-4 sm:p-6 space-y-5">
        {loading || (!breakdown && !error) ? (
          <Skeleton className="h-[260px] w-full bg-muted/50" />
        ) : error || !breakdown ? (
          <div className="flex items-center gap-3 py-6">
            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary flex-shrink-0">
              <BarChart3 className="h-5 w-5" />
            </div>
            <p className="text-sm text-muted-foreground">
              Profit &amp; Loss could not be loaded. Please refresh the page.
            </p>
          </div>
        ) : isEmpty ? (
          <div className="flex items-center gap-3 py-6">
            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary flex-shrink-0">
              <BarChart3 className="h-5 w-5" />
            </div>
            <p className="text-sm text-muted-foreground">
              No profit and loss data for this selection yet.
            </p>
          </div>
        ) : (
          <>
            {/* Month-wise profit / loss bars — tap a month to filter it */}
            <div className="flex items-end gap-2 sm:gap-4 h-[150px] px-1" aria-hidden="true">
              {rows.map((row) => {
                const heightPct = Math.max(3, (Math.abs(row.profit) / maxAbsProfit) * 100);
                const dimmed = monthFilter !== 'All' && monthFilter !== row.month;
                return (
                  <button
                    key={row.month}
                    type="button"
                    title={`${row.label}: ${formatINRWithDecimals(row.profit)}`}
                    onClick={() =>
                      setMonthFilter(monthFilter === row.month ? 'All' : row.month)
                    }
                    className={cn(
                      'flex-1 flex flex-col items-center justify-end gap-1.5 h-full min-w-0 transition-opacity',
                      dimmed && 'opacity-30'
                    )}
                  >
                    <span
                      className={cn(
                        'text-[10px] sm:text-[11px] font-bold whitespace-nowrap',
                        row.profit > 0
                          ? 'text-emerald-600'
                          : row.profit < 0
                          ? 'text-rose-600'
                          : 'text-muted-foreground'
                      )}
                    >
                      ₹{Math.round(row.profit / 1000)}k
                    </span>
                    <span
                      className={cn(
                        'w-full max-w-[52px] rounded-t-md transition-all duration-500',
                        row.profit >= 0 ? 'bg-emerald-500' : 'bg-rose-500'
                      )}
                      style={{ height: `${heightPct * 0.72}%` }}
                    />
                    <span className="text-[10px] sm:text-[11px] font-semibold text-muted-foreground whitespace-nowrap">
                      {row.label.replace(' 20', ' ’')}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Month-wise table */}
            <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
              <table className="w-full text-xs sm:text-sm min-w-[520px]">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="text-left py-2.5 pr-3 font-bold">Month</th>
                    <th className="text-right py-2.5 px-3 font-bold">Orders</th>
                    <th className="text-right py-2.5 px-3 font-bold">Settlement</th>
                    <th className="text-right py-2.5 px-3 font-bold">Ads</th>
                    <th className="text-right py-2.5 pl-3 font-bold">Net Profit / Loss</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row) => (
                    <tr key={row.month} className="border-b border-border/60">
                      <td className="py-2.5 pr-3 font-semibold text-foreground whitespace-nowrap">
                        {row.label}
                      </td>
                      <td className="py-2.5 px-3 text-right text-foreground">{row.orders}</td>
                      <td className="py-2.5 px-3 text-right text-foreground whitespace-nowrap">
                        {formatINRWithDecimals(row.settlement)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-foreground whitespace-nowrap">
                        {formatINRWithDecimals(row.ads)}
                      </td>
                      <td
                        className={cn(
                          'py-2.5 pl-3 text-right font-bold whitespace-nowrap',
                          row.profit > 0
                            ? 'text-emerald-600'
                            : row.profit < 0
                            ? 'text-rose-600'
                            : 'text-foreground'
                        )}
                      >
                        {formatINRWithDecimals(row.profit)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-muted/40">
                    <td className="py-3 pr-3 font-black text-foreground whitespace-nowrap rounded-l-xl">
                      {monthFilter === 'All' ? 'Combined Total' : 'Total'}
                    </td>
                    <td className="py-3 px-3 text-right font-black text-foreground">
                      {total.orders}
                    </td>
                    <td className="py-3 px-3 text-right font-black text-foreground whitespace-nowrap">
                      {formatINRWithDecimals(total.settlement)}
                    </td>
                    <td className="py-3 px-3 text-right font-black text-foreground whitespace-nowrap">
                      {formatINRWithDecimals(total.ads)}
                    </td>
                    <td
                      className={cn(
                        'py-3 pl-3 text-right font-black whitespace-nowrap rounded-r-xl',
                        total.profit > 0
                          ? 'text-emerald-600'
                          : total.profit < 0
                          ? 'text-rose-600'
                          : 'text-foreground'
                      )}
                    >
                      {formatINRWithDecimals(total.profit)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
