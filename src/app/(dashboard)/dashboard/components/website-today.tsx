'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { formatINR } from '@/lib/format';
import { apiFetch } from '@/lib/apiFetch';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { ArrowUpRight, Globe } from 'lucide-react';
import type { RehanzaSummary } from '@/lib/rehanza/types';

/**
 * Small "Rehanza.in — today" strip for the main Dashboard.
 * Shows only what the live /dashboard/summary endpoint provides
 * (orders_today, sales_today, currency, status_counts). It never invents
 * profit / returns / RTO figures. If the website API is unavailable or not
 * configured, it degrades to a quiet muted card — it never breaks the page.
 */
export function WebsiteToday() {
  const [summary, setSummary] = useState<RehanzaSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [available, setAvailable] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await apiFetch('/api/website/summary');
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok || !json.success) {
          setAvailable(false);
          return;
        }
        const data = json.data as RehanzaSummary;
        const statusCounts = Array.isArray(data.status_counts) ? {} : data.status_counts || {};
        setSummary({ ...data, status_counts: statusCounts });
      } catch {
        if (!cancelled) setAvailable(false);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <Badge
          variant="outline"
          className="glass-pill h-6 px-2 rounded-md border border-indigo-500/30 bg-indigo-500/10 font-bold text-[10px] uppercase tracking-wider text-indigo-300"
        >
          Website
        </Badge>
        <h2 className="text-lg font-black tracking-tight text-white font-headline">Rehanza.in — Today</h2>
        <Link
          href="/website"
          className="ml-auto text-xs text-indigo-300 hover:text-white font-bold flex items-center gap-1 transition-colors"
        >
          <span>Open website page</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="seller-card p-4 flex flex-wrap items-center gap-x-8 gap-y-3">
        <span className="flex items-center gap-2 text-slate-300">
          <Globe className="h-4 w-4 text-indigo-400" />
          <span className="text-xs font-bold uppercase tracking-wider">rehanza.in</span>
        </span>
        {loading ? (
          <>
            <Skeleton className="h-6 w-24 bg-white/10" />
            <Skeleton className="h-6 w-24 bg-white/10" />
          </>
        ) : !available || !summary ? (
          <span className="text-sm font-bold text-slate-300/70">
            Website data unavailable — check the server API configuration.
          </span>
        ) : (
          <>
            <span className="text-sm">
              <span className="text-slate-300/70 font-bold">Orders today: </span>
              <span className="font-black text-white">{summary.orders_today}</span>
            </span>
            <span className="text-sm">
              <span className="text-slate-300/70 font-bold">Sales today: </span>
              <span className="font-black text-white">{formatINR(summary.sales_today)}</span>
            </span>
            {Object.entries(summary.status_counts).map(([status, count]) => (
              <span key={status} className="text-sm">
                <span className={cn('font-bold capitalize text-slate-300/70')}>{status}: </span>
                <span className="font-black text-white">{count}</span>
              </span>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
