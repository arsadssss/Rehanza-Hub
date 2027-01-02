"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CalendarDays, Globe, Package, Tag, Truck, type LucideIcon } from "lucide-react";

/**
 * Widget-style small cards at the top of the Sales Channels page
 * (owner order 2 Jan 2027): Total Pending, Dispatch Today, Upcoming
 * (separate — never inside Total Pending), Pending
 * Sales (amount sum of the pending orders) and platform-wise pending — both accounts combined, same
 * numbers as the iPhone/Mac widgets (shared /api/marketplace/summary
 * → getOrdersSummary). Fresh on page open, auto-refresh every minute
 * and whenever the tab regains focus.
 */

interface PlatformSummary {
  pending: number | null;
  upcoming?: number | null;
  available?: boolean;
}

interface Summary {
  totalPending: number;
  totalUpcoming?: number;
  dispatchToday: number;
  pendingSales?: number;
  pendingSalesMissingAmount?: number;
  totalSales: number;
  platforms: Record<string, PlatformSummary>;
  serverTime: string;
}

const PLATFORM_CARDS = [
  { key: "amazon", label: "Amazon", image: "/images/platforms/amazon.svg" },
  { key: "flipkart", label: "Flipkart", image: "/images/platforms/flipkart.svg" },
  { key: "meesho", label: "Meesho", image: "/images/platforms/meesho.svg" },
  { key: "myntra", label: "Myntra", image: "/images/platforms/myntra.svg" },
  { key: "website", label: "Website", image: null },
] as const;

function MetricCard({
  label,
  value,
  sub,
  icon: Icon,
  primary = false,
}: {
  label: string;
  value: string;
  sub: string;
  icon: LucideIcon;
  primary?: boolean;
}) {
  return (
    <div className={cn(
      "relative flex min-w-0 flex-col overflow-hidden rounded-2xl border p-3 shadow-sm sm:p-4 xl:p-5",
      primary ? "border-[#087346] bg-[#087346]" : "border-neutral-200 bg-white"
    )}>
      <div className="flex min-w-0 items-start justify-between gap-1.5 sm:gap-2">
        <p className={cn(
          "text-[10px] font-bold uppercase leading-tight tracking-wide sm:text-xs",
          primary ? "text-[#ffffff]" : "text-neutral-700"
        )}>{label}</p>
        <span className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full sm:h-10 sm:w-10",
          primary ? "bg-[#258b60] text-[#ffffff]" : "bg-[#e7f5ed] text-[#087346]"
        )} aria-hidden="true">
          <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
        </span>
      </div>
      <p className={cn(
        "mt-1 break-words text-[clamp(1.5rem,3vw,2.6rem)] font-black leading-none tracking-tight tabular-nums sm:mt-2 xl:text-[clamp(2rem,3vw,3.2rem)]",
        primary ? "text-[#ffffff]" : "text-neutral-900"
      )}>{value}</p>
      <p className={cn(
        "mt-2 text-[11px] font-medium leading-snug sm:text-xs",
        primary ? "text-[#ecfdf5]" : "text-neutral-600"
      )}>{sub}</p>
    </div>
  );
}

export function PendingCards() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [failed, setFailed] = useState(false);
  const requestId = useRef(0);
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (busy.current || document.visibilityState === "hidden") return;
    busy.current = true;
    const id = ++requestId.current;
    try {
      // This endpoint is both-accounts combined and uses the same session
      // cookie as the prior request. Bypass only this endpoint's cache,
      // rather than clear every unrelated CRM GET on each minute/focus.
      const res = await fetch("/api/marketplace/summary", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Could not load summary");
      if (id !== requestId.current) return;
      setSummary(json);
      setFailed(false);
    } catch {
      if (id !== requestId.current) return;
      // Keep the last good numbers; only flag failure before first load.
      setFailed(true);
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 60_000);
    const onFocus = () => load();
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const num = (value: number | null | undefined) =>
    value === null || value === undefined ? "—" : String(value);
  const updated = summary
    ? new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).format(new Date(summary.serverTime))
    : null;

  return (
    <section aria-label="Pending orders summary" className="min-w-0 space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h1 className="text-2xl font-black tracking-tight text-neutral-900 sm:text-3xl lg:text-4xl">Sales Channels</h1>
        <p className={cn(
          "flex items-center gap-2 text-xs font-semibold sm:text-sm",
          failed ? "text-neutral-600" : "text-[#087346]"
        )}>
          <span className={cn("h-2 w-2 shrink-0 rounded-full", failed ? "bg-red-500" : updated ? "bg-emerald-500" : "bg-neutral-400")} aria-hidden="true" />
          {failed && !summary
            ? "Summary unavailable — retrying automatically"
            : updated
              ? `${failed ? "Last updated" : "Live · Updated"} ${updated} IST`
              : "Loading summary…"}
        </p>
      </div>
      <div className="grid grid-cols-2 items-stretch gap-2.5 lg:grid-cols-4 lg:gap-3">
        <MetricCard
          label="Total Pending"
          value={summary ? num(summary.totalPending) : "—"}
          sub="Not picked · both accounts"
          icon={Package}
          primary
        />
        <MetricCard
          label="Dispatch Today"
          value={summary ? num(summary.dispatchToday) : "—"}
          sub="By platform cutoff"
          icon={Truck}
        />
        <MetricCard
          label="Upcoming"
          value={summary ? num(summary.totalUpcoming ?? 0) : "—"}
          sub="Not in pending yet"
          icon={CalendarDays}
        />
        <MetricCard
          label="Pending Sales"
          value={summary ? formatINR(summary.pendingSales ?? 0) : "—"}
          sub={
            summary && (summary.pendingSalesMissingAmount ?? 0) > 0
              ? `Pending orders total · ${summary.pendingSalesMissingAmount} without amount`
              : "Pending orders total"
          }
          icon={Tag}
        />
      </div>
      <div aria-label="Pending orders by platform" className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-200 shadow-sm sm:grid-cols-3 lg:grid-cols-5">
        {PLATFORM_CARDS.map(({ key, label, image }) => (
          <div key={key} className="min-w-0 bg-white px-3 py-3 last:col-span-2 sm:px-4 lg:px-5 lg:py-4 lg:last:col-span-1">
            <div className="flex min-w-0 items-center gap-2">
              {image ? (
                <img src={image} alt="" width={24} height={24} className="h-6 w-6 shrink-0 object-contain" />
              ) : <Globe className="h-6 w-6 shrink-0 text-[#087346]" aria-hidden="true" />}
              <p className="truncate text-[10px] font-bold uppercase tracking-wide text-neutral-800 sm:text-xs">{label}</p>
            </div>
            <p className="mt-2 text-2xl font-black leading-none tabular-nums text-neutral-900 sm:text-3xl">
              {summary ? num(summary.platforms[key]?.pending) : "—"}
            </p>
            <p className="mt-1 text-xs font-medium text-neutral-600">Pending</p>
          </div>
        ))}
      </div>
      <p className="flex items-start gap-2 text-xs font-medium leading-relaxed text-neutral-600">
        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#087346]" aria-hidden="true" />
        <span><strong className="font-semibold text-neutral-800">Cutoff:</strong> Flipkart 2 PM · Meesho 11 AM · Amazon/Myntra 4 PM</span>
      </p>
    </section>
  );
}
