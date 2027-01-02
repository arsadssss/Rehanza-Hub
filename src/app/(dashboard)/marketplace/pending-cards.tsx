"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/apiFetch";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";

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
  { key: "amazon", label: "Amazon", dot: "bg-[#FF9900]" },
  { key: "flipkart", label: "Flipkart", dot: "bg-[#2874F0]" },
  { key: "meesho", label: "Meesho", dot: "bg-[#F43397]" },
  { key: "myntra", label: "Myntra", dot: "bg-[#FF3F6C]" },
  { key: "website", label: "Website", dot: "bg-[#087346]" },
] as const;

function Card({
  label,
  value,
  sub,
  dot,
  valueClass,
  href,
}: {
  label: string;
  value: string;
  sub?: string;
  dot?: string;
  valueClass?: string;
  href?: string;
}) {
  const inner = (
    <>
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase leading-tight tracking-wide text-neutral-500">
        {dot && <span className={cn("h-2 w-2 shrink-0 rounded-full", dot)} aria-hidden />}
        <span>{label}</span>
      </p>
      <p className={cn("mt-1 truncate text-xl font-black tabular-nums text-neutral-900 sm:text-2xl", valueClass)}>
        {value}
      </p>
      {sub && <p className="mt-0.5 truncate text-[11px] font-medium text-neutral-500">{sub}</p>}
    </>
  );
  const cls = "block min-w-0 rounded-2xl border border-neutral-200 bg-white px-3 py-3 sm:px-4";
  return href ? (
    <Link href={href} className={cn(cls, "transition-all hover:-translate-y-0.5 hover:shadow-sm")} title="Open these orders">
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

export function PendingCards() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [failed, setFailed] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      // no-store bypasses the apiFetch GET cache — cards stay fresh.
      const res = await apiFetch("/api/marketplace/summary", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Could not load summary");
      if (id !== requestId.current) return;
      setSummary(json);
      setFailed(false);
    } catch {
      if (id !== requestId.current) return;
      // Keep the last good numbers; only flag failure before first load.
      setFailed(true);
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
    <section aria-label="Pending orders summary" className="space-y-2 sm:space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        <Card
          label="Not picked (Pending + Ready to Ship)"
          value={summary ? num(summary.totalPending) : "—"}
          sub="Both accounts · tap to view"
          valueClass="text-[#087346]"
          href="/marketplace?tab=all&status=not-picked&range=all"
        />
        <Card
          label="Dispatch Today"
          value={summary ? num(summary.dispatchToday) : "—"}
          sub="By platform cutoff"
          valueClass="text-amber-600"
        />
        <Card
          label="Upcoming"
          value={summary ? num(summary.totalUpcoming ?? 0) : "—"}
          sub="Not in pending yet"
          valueClass="text-sky-600"
        />
        <Card
          label="Pending Sales"
          value={summary ? formatINR(summary.pendingSales ?? 0) : "—"}
          sub={
            summary && (summary.pendingSalesMissingAmount ?? 0) > 0
              ? `Not-picked orders total · ${summary.pendingSalesMissingAmount} without amount`
              : "Not-picked orders total"
          }
        />
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 sm:gap-3">
        {PLATFORM_CARDS.map(({ key, label, dot }) => (
          <Card
            key={key}
            label={label}
            dot={dot}
            value={summary ? num(summary.platforms[key]?.pending) : "—"}
            sub="Pending"
          />
        ))}
      </div>
      <p className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-500">
        <span className={cn("h-1.5 w-1.5 rounded-full", failed && !summary ? "bg-red-500" : "bg-emerald-500")} aria-hidden />
        {failed && !summary
          ? "Summary unavailable — retrying automatically"
          : updated
            ? `Live · Updated ${updated} IST · Cutoff Flipkart 2 PM · Meesho 11 AM · Amazon/Myntra 4 PM`
            : "Loading summary…"}
      </p>
    </section>
  );
}
