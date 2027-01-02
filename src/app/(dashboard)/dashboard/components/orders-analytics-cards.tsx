"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { FilterSelect } from "@/components/ui/filter-select";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardNumber } from "./dashboard-motion";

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
  { key: "amazon", label: "Amazon", dot: "bg-[#FF9900]", logo: "/images/platforms/amazon.svg", tint: "#fff4df" },
  { key: "flipkart", label: "Flipkart", dot: "bg-[#2874F0]", logo: "/images/platforms/flipkart.svg", tint: "#edf5ff" },
  { key: "meesho", label: "Meesho", dot: "bg-[#F43397]", logo: "/images/platforms/meesho.svg", tint: "#ffedf4" },
  { key: "myntra", label: "Myntra", dot: "bg-[#FF3F6C]", logo: "/images/platforms/myntra.svg", tint: "#fff0f1" },
  { key: "website", label: "Website", dot: "bg-[#087346]", logo: "/images/favicon.png", tint: "#eaf7ee" },
] as const;

const displayOrderNumber = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : String(value);

type DailyIllustration = "wallet" | "orders" | "truck" | "pending" | "calendar";

function DailyKpi({
  label, value, sub, href, illustration, background, color, secondaryColor,
}: {
  label: string; value: string; sub: string; href: string;
  illustration: DailyIllustration; background: string; color: string; secondaryColor?: string;
}) {
  return (
    <Link href={href} title="Open these orders in Sales Channels"
      className="daily-kpi" style={{ backgroundColor: background, color }}>
      <span className="daily-kpi-label" style={{ color: secondaryColor ?? color }}>{label}</span>
      <span className="daily-kpi-number"><DashboardNumber value={value} /></span>
      <span className="daily-kpi-sub" style={{ color: secondaryColor ?? color }}>{sub}</span>
      {/* Local decorative SVG assets; no remote requests or extra data access. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/images/dashboard-illustrations/${illustration}.svg`} alt="" aria-hidden="true"
        width={128} height={128} decoding="async" className={cn("daily-illustration", illustration === "orders" && "daily-orders-art")} />
    </Link>
  );
}

/** Pure render only: exactly the same summary values and drilldown URLs. */
export function DailyOrdersMetrics({ summary }: { summary: Summary }) {
  return (
    <>
      <div className="daily-hero-grid mt-4">
        <DailyKpi label="Today’s sales" value={formatINR(summary.totalSales)} sub="Selling price total"
          href="/marketplace?tab=all&range=today" illustration="wallet" background="#0b6b46" color="#ffffff" secondaryColor="#cfedda" />
        <DailyKpi label="Orders" value={displayOrderNumber(summary.totalOrders)} sub="All platforms"
          href="/marketplace?tab=all&range=today" illustration="orders" background="#e4f6eb" color="#073f2b" secondaryColor="#32684d" />
      </div>
      <div className="daily-status-grid mt-2">
        <DailyKpi label="Dispatch today" value={displayOrderNumber(summary.dispatchToday)} sub="By platform cutoff"
          href="/marketplace?tab=all&status=not-picked&range=all" illustration="truck" background="#fff0d6" color="#986016" />
        <DailyKpi label="Total pending" value={displayOrderNumber(summary.totalPending)} sub="Not picked yet"
          href="/marketplace?tab=all&status=not-picked&range=all" illustration="pending" background="#edf8ec" color="#176e45" />
        <DailyKpi label="Upcoming" value={displayOrderNumber(summary.totalUpcoming ?? 0)} sub="Not pending yet"
          href="/marketplace?tab=all&status=Upcoming&range=all" illustration="calendar" background="#edf5ff" color="#176ba2" />
      </div>
      <div className="mt-4">
        <h3 className="text-base font-bold tracking-tight">Orders by platform</h3>
        <div className="daily-platform-head mt-1.5">
          <span>Platform</span><span className="text-right">Today</span><span className="text-right">Pending</span>
        </div>
        <div className="mt-1.5 grid gap-1.5">
          {PLATFORM_CARDS.map(({ key, label, logo, tint }) => {
            const platform = summary.platforms[key];
            const down = platform?.todayOrders === null || platform?.todayOrders === undefined;
            const hasPending = !down && typeof platform.pending === "number" && platform.pending > 0;
            return (
              <Link key={key} href={`/marketplace?tab=all&range=today&platform=${encodeURIComponent(label)}`}
                title={`Open today's ${label} orders`}
                className="daily-platform-row" style={{ backgroundColor: tint }}>
                <span className="flex min-w-0 items-center gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={logo} alt="" width={36} height={36} decoding="async" className="daily-platform-logo" />
                  <span className="daily-platform-name">{label}
                    {down && <span className="block text-[10px] font-normal text-neutral-500">Unavailable</span>}
                  </span>
                </span>
                <span className={cn("daily-platform-number", (down || platform.todayOrders === 0) && "text-[#718177]")}>
                  <DashboardNumber value={down ? "—" : displayOrderNumber(platform.todayOrders)} />
                </span>
                <span className={cn("daily-platform-number", hasPending ? "daily-pending-count bg-[#f8d4e5] text-[#a6205e]" : "text-[#718177]")}>
                  <DashboardNumber value={down ? "—" : displayOrderNumber(platform.pending)} />
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </>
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

  const unavailable = failed && !summary;

  return (
    <Card className="h-full transition-all duration-300 hover:shadow-[0_16px_40px_rgba(16,16,16,0.10)]">
      <CardContent className="daily-orders-v2 flex h-full flex-col p-3 sm:p-5 lg:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="daily-title">Daily orders</h2>
            <p className="daily-subtitle mt-1">Today · Both accounts</p>
          </div>
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold",
              unavailable ? "bg-red-500/10 text-red-600" : failed ? "bg-amber-500/10 text-amber-700" : "bg-emerald-500/10 text-emerald-600",
            )}
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", unavailable ? "bg-red-500" : failed ? "bg-amber-500" : "bg-emerald-500 animate-pulse")} aria-hidden />
            {unavailable ? "Unavailable" : failed ? "Retrying" : !summary ? "Loading" : "Live"}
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
          <DailyOrdersMetrics summary={summary} />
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
  { key: "returned", label: "Return", title: "Customer returns", status: "Return", color: "#b93355", tint: "#fdebf0", track: "#f2d5de", ring: true },
  { key: "rto", label: "RTO", title: "RTO", status: "RTO", color: "#7550bf", tint: "#f1ecfb", track: "#dfd0f4", ring: true },
  { key: "cancelled", label: "Cancel", title: "Cancellation", status: "Cancelled", color: "#a86b1b", tint: "#fff3db", track: "#f2dfba", ring: false },
  { key: "delivered", label: "Delivered", title: "Delivered", status: "Delivered", color: "#107a50", tint: "#e9f7ec", track: "#cce8d3", ring: false },
] as const;

const pct = (count: number | null, total: number | null) =>
  count === null || total === null || total === 0
    ? "—"
    : `${Math.round((count / total) * 1000) / 10}%`;

/** Same rate calculation; clamp only the graphic's dimensions. */
function visualPercent(rate: string) {
  const value = Number.parseFloat(rate);
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : null;
}

type Outcome = (typeof OUTCOMES)[number];
function OutcomeTile({ outcome, count, total, href }: {
  outcome: Outcome; count: number | null; total: number | null; href: string;
}) {
  const rate = pct(count, total);
  const fraction = visualPercent(rate);
  return (
    <Link href={href} title="Open these orders in Sales Channels"
      className={cn("returns-outcome-tile", outcome.ring && "returns-outcome-ring-tile")}
      style={{ color: outcome.color, backgroundColor: outcome.tint }}>
      <span className="returns-tile-label">{outcome.title}</span>
      <div className="returns-tile-body">
        <div className="min-w-0">
          <span className="returns-big-number"><DashboardNumber value={count === null ? "—" : String(count)} /></span>
          {outcome.ring && <span className="returns-tile-sub">Orders</span>}
        </div>
        {outcome.ring ? (
          <div className="returns-ring">
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <circle cx="50" cy="50" r="43" stroke={outcome.track} strokeWidth="9" fill="none" />
              {fraction !== null && fraction > 0 && (
                <circle className="returns-ring-fill" cx="50" cy="50" r="43" stroke={outcome.color}
                  strokeWidth="9" fill="none" pathLength={100} strokeLinecap="round"
                  transform="rotate(-90 50 50)" strokeDasharray={`${fraction} 100`} />
              )}
            </svg>
            <span className="returns-ring-text">
              <strong><DashboardNumber value={rate} /></strong>
              <small>of total</small>
            </span>
          </div>
        ) : (
          <span className="returns-rate-inline"><DashboardNumber value={rate} /><span> of total</span></span>
        )}
      </div>
      {!outcome.ring && (
        <div className="returns-progress-track" style={{ backgroundColor: outcome.track }} aria-hidden="true">
          {fraction !== null && fraction > 0 && (
            <div className="animate-progress-grow dashboard-progress-motion h-full rounded-full"
              style={{ width: `${fraction}%`, backgroundColor: outcome.color }} />
          )}
        </div>
      )}
    </Link>
  );
}

/** Pure UI; all original count and percentage fields and platform/status URLs
 * are passed through from the operational Sales Channels analytics response. */
export function ReturnsRtoMetrics({ data, hrefFor }: {
  data: Analytics; hrefFor: (status?: string, platform?: string) => string;
}) {
  const totals = data.totals;
  return (
    <div className="mt-3" key={data.range}>
      <Link href={hrefFor()} title="Open these orders in Sales Channels" className="returns-total-tile">
        <span className="returns-tile-label text-[#cfedda]">Total orders</span>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pr-16">
          <span className="returns-total-number"><DashboardNumber value={totals.total === null ? "—" : String(totals.total)} /></span>
          <span className="returns-tile-sub text-[#c6e9d6]">{RANGE_OPTIONS.find((r) => r.value === data.range)?.label}</span>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/dashboard-illustrations/orders.svg" width={128} height={128} alt="" aria-hidden="true"
          decoding="async" className="returns-total-icon" />
      </Link>
      <div className="returns-outcome-grid mt-2">
        {OUTCOMES.map((outcome) => (
          <OutcomeTile key={outcome.key} outcome={outcome} count={totals[outcome.key]} total={totals.total} href={hrefFor(outcome.status)} />
        ))}
      </div>
      <div className="mt-4">
        <h3 className="returns-section-title">Platform breakdown</h3>
        <p className="daily-subtitle mt-0.5">Count and rate for each platform</p>
        <div className="mt-2 grid gap-1.5">
          {PLATFORM_CARDS.map(({ key, label, logo, tint }) => {
            const row = data.platforms[label];
            const down = !row || row.total === null;
            return (
              <div key={key} className="returns-platform-row" style={{ backgroundColor: tint }}>
                <Link href={hrefFor(undefined, label)} title={`Open ${label} orders`} className="returns-platform-main">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={logo} alt="" width={36} height={36} decoding="async" className="daily-platform-logo" />
                  <span className="min-w-0">
                    <span className="returns-platform-name">{label}</span>
                    <span className="returns-platform-total">
                      {down ? "Unavailable" : <><DashboardNumber value={String(row.total)} /> orders</>}
                    </span>
                  </span>
                </Link>
                {down ? (
                  <span className="returns-platform-unavailable">—</span>
                ) : OUTCOMES.map((outcome) => {
                  const count = row[outcome.key];
                  const rate = pct(count, row.total);
                  const display = (
                    <>
                      <span className="returns-platform-label">{outcome.label}</span>
                      <strong style={{ color: count !== null && count > 0 ? outcome.color : "#65796e" }}>
                        <DashboardNumber value={count === null ? "—" : String(count)} />
                      </strong>
                      <small><DashboardNumber value={rate} /></small>
                    </>
                  );
                  return count === null ? (
                    <span key={outcome.key} className="returns-platform-stat">{display}</span>
                  ) : (
                    <Link key={outcome.key} href={hrefFor(outcome.status, label)} title={`Open ${label} ${outcome.status} orders`}
                      className="returns-platform-stat">{display}</Link>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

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
      <CardContent className="daily-orders-v2 returns-rto-v2 flex h-full flex-col p-3 sm:p-5 lg:p-6">
        <div>
          <h2 className="daily-title">Returns &amp; RTO analytics</h2>
          <p className="daily-subtitle mt-1">Operational orders · Both accounts</p>
          <FilterSelect
            label="Date range"
            icon={CalendarDays}
            value={range}
            options={RANGE_OPTIONS}
            onChange={(v) => setRange(v)}
            className="mt-3 w-full"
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
            <ReturnsRtoMetrics data={data} hrefFor={hrefFor} />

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
