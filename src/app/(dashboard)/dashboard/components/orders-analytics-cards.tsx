"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, PackageCheck, Undo2 } from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { FilterSelect } from "@/components/ui/filter-select";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Dashboard Daily Orders + operational Returns & RTO Analytics
 * (owner order 2 Jan 2027). Daily Orders reads the exact Sales
 * Channels summary API (/api/marketplace/summary → getOrdersSummary)
 * so dashboard, Sales page and widgets always match. Returns & RTO
 * reads operational Sales Channels orders only — the imported
 * reconciliation return/RTO stays separately labelled elsewhere and
 * never replaces these numbers. Missing data shows Unavailable,
 * never a fake zero. Every card drills into Sales Channels with the
 * same platform/status/date filter.
 */

interface PlatformSummary {
  pending: number | null;
  upcoming?: number | null;
  todayOrders: number | null;
  sales: number | null;
  available?: boolean;
}

interface Summary {
  totalOrders: number;
  totalSales: number;
  totalPending: number;
  totalUpcoming?: number;
  dispatchToday: number;
  platforms: Record<string, PlatformSummary>;
  serverTime: string;
}

const PLATFORM_CARDS = [
  { key: "amazon", label: "Amazon", dot: "bg-[#FF9900]" },
  { key: "flipkart", label: "Flipkart", dot: "bg-[#2874F0]" },
  { key: "meesho", label: "Meesho", dot: "bg-[#F43397]" },
  { key: "myntra", label: "Myntra", dot: "bg-[#FF3F6C]" },
  { key: "website", label: "Website", dot: "bg-[#087346]" },
] as const;

function Metric({
  label,
  value,
  sub,
  href,
  valueClass,
}: {
  label: string;
  value: string;
  sub?: string;
  href: string;
  valueClass?: string;
}) {
  return (
    <Link
      href={href}
      title="Open these orders in Sales Channels"
      className="group block min-w-0 rounded-2xl border border-neutral-200 bg-white px-3 py-3 transition-all hover:-translate-y-0.5 hover:shadow-sm sm:px-4"
    >
      <p className="flex items-center gap-1 text-[11px] font-bold uppercase leading-tight tracking-wide text-neutral-500">
        <span className="min-w-0 flex-1">{label}</span>
        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-50 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
      </p>
      <p className={cn("mt-1 truncate text-xl font-black tabular-nums text-neutral-900 sm:text-2xl", valueClass)}>
        {value}
      </p>
      {sub && <p className="mt-0.5 truncate text-[11px] font-medium text-neutral-500">{sub}</p>}
    </Link>
  );
}

export function DailyOrdersCard() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [failed, setFailed] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const res = await apiFetch("/api/marketplace/summary", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Could not load summary");
      if (id !== requestId.current) return;
      setSummary(json);
      setFailed(false);
    } catch {
      if (id !== requestId.current) return;
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 60_000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  const num = (value: number | null | undefined) =>
    value === null || value === undefined ? "—" : String(value);
  const unavailable = failed && !summary;

  return (
    <Card className="h-full transition-all duration-300 hover:shadow-[0_16px_40px_rgba(16,16,16,0.10)]">
      <CardContent className="flex h-full flex-col p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <PackageCheck className="h-4 w-4" aria-hidden /> Daily Orders
            </p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">
              Today · both accounts · same data as Sales Channels
            </p>
          </div>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black",
              unavailable ? "bg-red-500/10 text-red-600" : "bg-emerald-500/10 text-emerald-600",
            )}
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", unavailable ? "bg-red-500" : "bg-emerald-500")} aria-hidden />
            {unavailable ? "Unavailable" : "Live"}
          </span>
        </div>

        {!summary && !unavailable ? (
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-[76px] rounded-2xl" />
            ))}
          </div>
        ) : unavailable ? (
          <p className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            Order data unavailable — retrying automatically.
          </p>
        ) : summary ? (
          <>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
              <Metric
                label="Today Orders"
                value={num(summary.totalOrders)}
                sub="All platforms"
                href="/marketplace?tab=all&range=today"
              />
              <Metric
                label="Today Sales"
                value={formatINR(summary.totalSales)}
                sub="Selling price total"
                href="/marketplace?tab=all&range=today"
              />
              <Metric
                label="Dispatch Today"
                value={num(summary.dispatchToday)}
                sub="By platform cutoff"
                valueClass="text-amber-600"
                href="/marketplace?tab=all&status=not-picked&range=all"
              />
              <Metric
                label="Total Pending"
                value={num(summary.totalPending)}
                sub="Not picked yet"
                valueClass="text-[#087346]"
                href="/marketplace?tab=all&status=not-picked&range=all"
              />
              <Metric
                label="Upcoming"
                value={num(summary.totalUpcoming ?? 0)}
                sub="Not in pending yet"
                valueClass="text-sky-600"
                href="/marketplace?tab=all&status=Upcoming&range=all"
              />
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:mt-3 sm:grid-cols-5 sm:gap-3">
              {PLATFORM_CARDS.map(({ key, label, dot }) => {
                const platform = summary.platforms[key];
                const down = platform?.todayOrders === null || platform?.todayOrders === undefined;
                return (
                  <Link
                    key={key}
                    href={`/marketplace?tab=all&range=today&platform=${encodeURIComponent(label)}`}
                    title={`Open today's ${label} orders`}
                    className="block min-w-0 rounded-2xl border border-neutral-200 bg-white px-3 py-3 transition-all hover:-translate-y-0.5 hover:shadow-sm"
                  >
                    <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase leading-tight tracking-wide text-neutral-500">
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", dot)} aria-hidden />
                      <span className="truncate">{label}</span>
                    </p>
                    <p className="mt-1 truncate text-xl font-black tabular-nums text-neutral-900">
                      {down ? "—" : num(platform.todayOrders)}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] font-medium text-neutral-500">
                      {down ? "Unavailable" : `Today · ${num(platform.pending)} pending`}
                    </p>
                  </Link>
                );
              })}
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

type AnalyticsRange = "today" | "7d" | "month" | "all";

const RANGE_OPTIONS: { value: AnalyticsRange; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 Days" },
  { value: "month", label: "This Month" },
  { value: "all", label: "All Time" },
];

interface OutcomeCounts {
  total: number | null;
  returned: number | null;
  rto: number | null;
  cancelled: number | null;
  delivered: number | null;
}

interface Analytics {
  range: AnalyticsRange;
  websiteAvailable: boolean;
  partial: boolean;
  totals: OutcomeCounts;
  platforms: Record<string, OutcomeCounts>;
}

const OUTCOMES = [
  { key: "returned", label: "Return", status: "Return", valueClass: "text-rose-600" },
  { key: "rto", label: "RTO", status: "RTO", valueClass: "text-purple-600" },
  { key: "cancelled", label: "Cancellation", status: "Cancelled", valueClass: "text-red-600" },
  { key: "delivered", label: "Delivered", status: "Delivered", valueClass: "text-emerald-600" },
] as const;

const pct = (count: number | null, total: number | null) =>
  count === null || total === null || total === 0
    ? "—"
    : `${Math.round((count / total) * 1000) / 10}%`;

export function ReturnsRtoAnalyticsCard() {
  const [range, setRange] = useState<AnalyticsRange>("7d");
  const [data, setData] = useState<Analytics | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const requestId = useRef(0);

  const load = useCallback(async (nextRange: AnalyticsRange) => {
    const id = ++requestId.current;
    // Skeleton until the new range lands — never show the previous
    // range's figures under the new date label.
    setLoading(true);
    try {
      const res = await apiFetch(`/api/marketplace/orders-analytics?range=${nextRange}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Could not load analytics");
      if (id !== requestId.current) return;
      setData(json);
      setFailed(false);
    } catch {
      if (id !== requestId.current) return;
      setFailed(true);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(range);
  }, [load, range]);

  const unavailable = failed && !data;
  const stale = failed && !!data;
  // Figures belong to data.range; while a different range is loading
  // (or after it failed) they must not wear the new range's label.
  const rangeMismatch = !!data && data.range !== range;
  const showSkeleton = loading || rangeMismatch;
  const totals = data?.totals;
  const hrefFor = (status?: string, platform?: string) => {
    const params = new URLSearchParams({ tab: "all", range: data?.range ?? range });
    if (status) params.set("status", status);
    if (platform) params.set("platform", platform);
    return `/marketplace?${params.toString()}`;
  };

  return (
    <Card className="h-full transition-all duration-300 hover:shadow-[0_16px_40px_rgba(16,16,16,0.10)]">
      <CardContent className="flex h-full flex-col p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <Undo2 className="h-4 w-4" aria-hidden /> Returns &amp; RTO Analytics
            </p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">
              Operational Sales Channels orders · both accounts
            </p>
          </div>
          <FilterSelect
            label="Date range"
            icon={CalendarDays}
            value={range}
            options={RANGE_OPTIONS}
            onChange={(v) => setRange(v)}
            className="w-40 shrink-0"
          />
        </div>

        {showSkeleton && !unavailable ? (
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3" aria-busy="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-[76px] rounded-2xl" />
            ))}
            <Skeleton className="col-span-2 h-[180px] rounded-2xl sm:col-span-3" />
          </div>
        ) : unavailable ? (
          <p className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            Analytics unavailable — please retry.
          </p>
        ) : data && totals ? (
          <>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
              <Metric
                label="Total Orders"
                value={totals.total === null ? "—" : String(totals.total)}
                sub={RANGE_OPTIONS.find((r) => r.value === data.range)?.label}
                href={hrefFor()}
              />
              {OUTCOMES.map(({ key, label, status, valueClass }) => (
                <Metric
                  key={key}
                  label={label}
                  value={totals[key] === null ? "—" : String(totals[key])}
                  sub={`${pct(totals[key], totals.total)} of total`}
                  valueClass={valueClass}
                  href={hrefFor(status)}
                />
              ))}
            </div>

            <div className="mt-4 overflow-x-auto rounded-2xl border border-neutral-200">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="bg-[#111111] text-xs uppercase tracking-wide text-white">
                    <th className="whitespace-nowrap px-4 py-3 font-semibold">Platform</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right font-semibold">Total</th>
                    {OUTCOMES.map(({ label }) => (
                      <th key={label} className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PLATFORM_CARDS.map(({ key, label, dot }) => {
                    const row = data.platforms[label];
                    const down = !row || row.total === null;
                    return (
                      <tr key={key} className="border-b border-neutral-100 last:border-0">
                        <td className="whitespace-nowrap px-4 py-3">
                          <Link
                            href={hrefFor(undefined, label)}
                            title={`Open ${label} orders`}
                            className="inline-flex items-center gap-1.5 font-bold text-neutral-900 hover:underline"
                          >
                            <span className={cn("h-2 w-2 rounded-full", dot)} aria-hidden />
                            {label}
                          </Link>
                        </td>
                        {down ? (
                          <td colSpan={5} className="px-4 py-3 text-right font-semibold text-neutral-500">
                            Unavailable
                          </td>
                        ) : (
                          <>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-black tabular-nums text-neutral-900">
                              {row.total}
                            </td>
                            {OUTCOMES.map(({ key: outcomeKey, status }) => (
                              <td key={outcomeKey} className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                                {row[outcomeKey] === null ? (
                                  <span className="font-semibold text-neutral-500">—</span>
                                ) : (
                                  <Link
                                    href={hrefFor(status, label)}
                                    title={`Open ${label} ${status} orders`}
                                    className="font-semibold text-neutral-900 hover:underline"
                                  >
                                    {row[outcomeKey]}{" "}
                                    <span className="text-[11px] font-medium text-neutral-500">
                                      ({pct(row[outcomeKey], row.total)})
                                    </span>
                                  </Link>
                                )}
                              </td>
                            ))}
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {(data.partial || stale) && (
              <p className="mt-3 text-[11px] font-semibold text-amber-600">
                {data.partial
                  ? "Website data unavailable — totals cover marketplaces only."
                  : "Refresh failed — showing last loaded data."}
              </p>
            )}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
