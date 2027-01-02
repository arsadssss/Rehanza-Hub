'use client';

import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { DashboardNumber } from './dashboard-motion';
import { getPulseRows, pulseShare, summarizePulse, type PulseRow } from './marketplace-pulse-data';

const NUMBER = new Intl.NumberFormat('en-IN');
const PERCENT = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });
const BAR_SHADES = ['#087346', '#379d68', '#70be91', '#b0d9bc'];

interface MarketplacePulseProps {
  rows: PulseRow[] | null;
  loading: boolean;
  error?: string | null;
  /** Coverage window label, e.g. "Last 7 Days · 27 Dec – 2 Jan". */
  coverageLabel?: string;
}

export function MarketplacePulse({ rows, loading, error, coverageLabel }: MarketplacePulseProps) {
  const { total, ranked, leaders } = summarizePulse(!error && rows ? rows : getPulseRows([], []));
  const share = pulseShare(leaders[0]?.units ?? null, total);
  const complete = total !== null;
  const leader = leaders.length === 1 ? leaders[0].platform : leaders.length > 1 ? 'Joint lead' : 'No orders';
  return (
    <Card className="h-full min-w-0 overflow-hidden">
      <CardContent className="flex h-full min-w-0 flex-col p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-headline text-lg font-black tracking-tight text-foreground">Marketplace Pulse</h3>
            <p className="mt-0.5 text-xs font-medium text-muted-foreground">
              Imported reconciliation units by platform{coverageLabel ? ` · ${coverageLabel}` : ''}
            </p>
          </div>
          {!loading && !complete && (
            <span className="rounded-full bg-muted px-2 py-1 text-[10px] font-bold text-muted-foreground">
              Partial data
            </span>
          )}
        </div>
        {loading ? (
          <div aria-label="Loading imported reconciliation units" role="status" className="space-y-3">
            <Skeleton className="h-[86px] w-full rounded-2xl" />
            {ranked.map(({ platform }) => <Skeleton key={platform} className="h-10 w-full rounded-lg" />)}
          </div>
        ) : (
          <>
            <div className="finexy-card-orange relative grid min-w-0 grid-cols-2 items-center gap-2 overflow-hidden rounded-2xl border p-3">
              <span aria-hidden="true" className="pointer-events-none absolute -right-7 -top-10 h-32 w-32 rounded-full bg-white/10" />
              <span aria-hidden="true" className="pointer-events-none absolute -bottom-9 right-10 h-24 w-24 rounded-full bg-white/5" />
              <div className="relative min-w-0">
                <p className="finexy-sub text-[10px] font-black uppercase tracking-wide">Total imported reconciliation units</p>
                <p className="mt-1 break-words font-headline text-[clamp(24px,7vw,36px)] font-black leading-tight tracking-tight tabular-nums !text-white">
                  <DashboardNumber value={total === null ? '—' : NUMBER.format(total)} />
                </p>
              </div>
              <div className="relative min-w-0 rounded-xl bg-white/15 p-2.5">
                <p className="finexy-sub text-[9px] font-black uppercase tracking-wide">Top platform</p>
                <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-1 gap-y-0">
                  <p className="break-words text-[13px] font-black !text-white" title={leaders.map((r) => r.platform).join(', ')}>
                    {complete ? leader : '—'}
                  </p>
                  {share !== null && leaders.length === 1 && <span className="text-xs font-black !text-white"><DashboardNumber value={`${PERCENT.format(share)}%`} /></span>}
                </div>
              </div>
            </div>
            <ul className="mt-2 divide-y divide-border/60">
              {ranked.map(({ platform, units }, index) => {
                const percent = pulseShare(units, total);
                return (
                  <li key={platform} className="grid min-w-0 grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-2.5 py-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-muted/40">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/images/platforms/${platform.toLowerCase()}.svg`} alt="" width={22} height={22} className="h-[22px] w-[22px] object-contain" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-black text-foreground">{platform}</p>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-primary/10" aria-hidden="true">
                        {percent !== null && percent > 0 && (
                          <div className="animate-progress-grow dashboard-progress-motion h-full rounded-full" style={{ width: `${percent}%`, backgroundColor: BAR_SHADES[index] }} />
                        )}
                      </div>
                    </div>
                    <div className="min-w-[3rem] text-right tabular-nums">
                      <p className={cn('font-headline text-base font-black leading-tight', units === null && 'text-muted-foreground')}>
                        <DashboardNumber value={units === null ? '—' : NUMBER.format(units)} />
                      </p>
                      <p className="text-[10px] font-semibold text-muted-foreground"><DashboardNumber value={percent === null ? '—' : `${PERCENT.format(percent)}%`} /></p>
                    </div>
                  </li>
                );
              })}
            </ul>
            {!complete ? (
              <p role="status" className="mt-2 text-[11px] text-muted-foreground">
                Some marketplace data is unavailable. Totals and shares are hidden until all sources load.
              </p>
            ) : total === 0 ? (
              <p className="mt-2 text-[11px] text-muted-foreground">No imported order units in this period.</p>
            ) : (
              <p className="mt-auto pt-2 text-[10px] text-muted-foreground">Based on existing reconciliation reports · Both accounts</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
