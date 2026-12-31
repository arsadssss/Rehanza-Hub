"use client";

import { useMemo } from "react";
import { Package, RotateCcw, Truck, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { normalizeReconciliationStatus } from "@/lib/reconciliation/status-normalizer";

type AnalyticsOrder = { status: string; orderDate: string; qty?: number };
type Bounds = { from?: string; to?: string };

export const OUTCOMES = [
  { key: "Delivered", label: "Delivered", color: "#0e7650" },
  { key: "Return", label: "Returned", color: "#d99a16" },
  { key: "RTO", label: "RTO", color: "#c65b76" },
  { key: "Cancelled", label: "Cancelled", color: "#ea6860" },
  { key: "Pending", label: "In progress", color: "#9ca3af" },
] as const;

export function buildOrderAnalytics(orders: AnalyticsOrder[], bounds: Bounds) {
  const counts = Object.fromEntries(OUTCOMES.map(o => [o.key, 0])) as Record<string, number>;
  const days = new Map<string, number>();
  // Same counting as reconciliation (financial-calculator): status via
  // the reconciliation normalizer, quantity-weighted, rate = status
  // quantity / total quantity. Cancel maps to the Cancelled bucket;
  // Shipped/Exchange/Unknown are still in progress.
  let total = 0;
  for (const order of orders) {
    const qty = Number.isFinite(order.qty) && (order.qty as number) > 0 ? (order.qty as number) : 1;
    const canonical = normalizeReconciliationStatus(order.status);
    const key = canonical === "Cancel" ? "Cancelled"
      : OUTCOMES.slice(0, 4).some(o => o.key === canonical) ? canonical : "Pending";
    counts[key] += qty;
    total += qty;
    if (/^\d{4}-\d{2}-\d{2}$/.test(order.orderDate)) {
      days.set(order.orderDate, (days.get(order.orderDate) || 0) + qty);
    }
  }
  const dates = [...days.keys()].sort();
  const start = bounds.from || dates[0];
  const end = bounds.to || dates.at(-1);
  const span = start && end ? Math.round((Date.parse(end) - Date.parse(start)) / 86400000) : 0;
  const monthly = span > 45;
  const series: { key: string; label: string; count: number }[] = [];
  const fmt = new Intl.DateTimeFormat("en-IN", monthly
    ? { month: "short", year: "2-digit", timeZone: "UTC" }
    : { day: "numeric", month: "short", timeZone: "UTC" });
  if (start && end && span >= 0 && Number.isFinite(span)) {
    if (monthly) {
      const months = new Map<string, number>();
      for (const [date, count] of days) {
        const key = date.slice(0, 7);
        months.set(key, (months.get(key) || 0) + count);
      }
      const cursor = new Date(start.slice(0, 7) + "-01T00:00:00Z");
      while (cursor.toISOString().slice(0, 7) <= end.slice(0, 7)) {
        const key = cursor.toISOString().slice(0, 7);
        series.push({ key, label: fmt.format(cursor), count: months.get(key) || 0 });
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      }
    } else {
      for (let i = 0; i <= span; i++) {
        const date = new Date(Date.parse(start) + i * 86400000);
        const key = date.toISOString().slice(0, 10);
        series.push({ key, label: fmt.format(date), count: days.get(key) || 0 });
      }
    }
  }
  return { total, counts, series, monthly };
}

export function orderRate(count: number, total: number) {
  return total ? Number((100 * count / total).toFixed(2)) + "%" : "—";
}

const number = new Intl.NumberFormat("en-IN");

export function OrderAnalytics({ orders, bounds, loading, unavailable }: {
  orders: AnalyticsOrder[];
  bounds: Bounds;
  loading: boolean;
  unavailable: boolean;
}) {
  const data = useMemo(() => buildOrderAnalytics(orders, bounds), [orders, bounds.from, bounds.to]);
  const ready = !loading && !unavailable;
  const metrics = [
    { label: "Orders", value: number.format(data.total), hint: "Selected period", Icon: Package, tone: "border-emerald-200 bg-emerald-50 text-emerald-900" },
    { label: "Return rate", value: orderRate(data.counts.Return, data.total), hint: number.format(data.counts.Return) + " returned", Icon: RotateCcw, tone: "border-amber-200 bg-amber-50 text-amber-900" },
    { label: "RTO rate", value: orderRate(data.counts.RTO, data.total), hint: number.format(data.counts.RTO) + " RTO", Icon: Truck, tone: "border-rose-200 bg-rose-50 text-rose-900" },
    { label: "Cancellation", value: orderRate(data.counts.Cancelled, data.total), hint: number.format(data.counts.Cancelled) + " cancelled", Icon: XCircle, tone: "border-red-200 bg-red-50 text-red-900" },
  ];
  let offset = 0;
  const stops = OUTCOMES.flatMap(o => {
    const from = offset;
    offset += data.total ? data.counts[o.key] / data.total * 100 : 0;
    return data.counts[o.key] ? [o.color + " " + from + "% " + offset + "%"] : [];
  });
  const max = Math.max(1, ...data.series.map(p => p.count));
  const point = (i: number) => 22 + (data.series.length === 1 ? 138 : i * 276 / Math.max(1, data.series.length - 1));
  const y = (count: number) => 122 - count * 100 / max;
  const line = data.series.map((p, i) => point(i) + "," + y(p.count)).join(" ");
  const labelIndexes = data.series.length <= 4 ? data.series.map((_, i) => i) : [0, Math.round((data.series.length - 1) / 2), data.series.length - 1];

  return (
    <section aria-label="Order analytics" className="min-w-0 space-y-2.5">
      <div className="grid min-w-0 grid-cols-2 gap-2.5 xl:grid-cols-4">
        {metrics.map(({ label, value, hint, Icon, tone }) => (
          <div key={label} className={cn("min-w-0 rounded-2xl border px-3 py-2.5 sm:px-4 sm:py-3", tone)}>
            <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold sm:text-sm">
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </div>
            <div className="mt-1 break-words text-2xl font-black leading-tight tabular-nums sm:text-3xl">
              {ready ? value : "—"}
            </div>
            <div className="mt-0.5 text-[11px] font-medium opacity-80">{ready ? hint : loading ? "Loading…" : "Unavailable"}</div>
          </div>
        ))}
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-2.5 lg:grid-cols-2">
        <div className="min-w-0 rounded-2xl border border-neutral-200 bg-white p-3.5 sm:p-4">
          <h3 className="text-sm font-bold text-neutral-900 sm:text-base">Order outcomes</h3>
          <div className="mt-2 flex min-w-0 items-center gap-3 sm:gap-4">
            <div className="relative grid aspect-square w-[40%] max-w-[128px] shrink-0 place-items-center rounded-full" role="img"
              aria-label={ready ? OUTCOMES.map(o => o.label + ": " + data.counts[o.key]).join(", ") : "Order outcomes unavailable"}
              style={{ background: ready && data.total ? "conic-gradient(" + stops.join(", ") + ")" : "#e5e7eb" }}>
              <div className="grid h-[70%] w-[70%] place-content-center rounded-full bg-white text-center text-neutral-900">
                <span className="text-xl font-black leading-tight tabular-nums sm:text-2xl">{ready ? number.format(data.total) : "—"}</span>
                <span className="text-[10px] font-medium text-neutral-500">orders</span>
              </div>
            </div>
            <ul className="min-w-0 flex-1 space-y-1.5 text-xs sm:text-sm">
              {OUTCOMES.map(o => <li key={o.key} className="flex items-center gap-1.5 text-neutral-700">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: o.color }} />
                <span className="min-w-0 flex-1">{o.label}</span>
                <strong className="shrink-0 tabular-nums text-neutral-900">{ready ? number.format(data.counts[o.key]) : "—"}</strong>
              </li>)}
            </ul>
          </div>
        </div>
        <div className="min-w-0 rounded-2xl border border-neutral-200 bg-white p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <h3 className="text-sm font-bold text-neutral-900 sm:text-base">Order trend</h3>
            <span className="text-[11px] font-medium text-neutral-500">{data.monthly ? "Monthly" : "Daily"}</span>
          </div>
          {ready && data.series.length > 0 ? (
            <div className="mt-2">
              <svg viewBox="0 0 320 139" role="img" aria-label="Number of orders over the selected period" className="h-[116px] w-full sm:h-[135px]" preserveAspectRatio="none">
                <defs><linearGradient id="marketplace-orders-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0e7650" stopOpacity=".22"/><stop offset="100%" stopColor="#0e7650" stopOpacity="0"/></linearGradient></defs>
                {[22, 72, 122].map(v => <line key={v} x1="22" x2="298" y1={v} y2={v} stroke="#e5e7eb" strokeDasharray="3 4" />)}
                <text x="1" y="25" fontSize="10" fill="#667085">{max}</text><text x="8" y="125" fontSize="10" fill="#667085">0</text>
                {data.series.length > 1 && <polygon points={point(0) + ",122 " + line + " " + point(data.series.length - 1) + ",122"} fill="url(#marketplace-orders-fill)" />}
                {data.series.length > 1 && <polyline points={line} fill="none" stroke="#0e7650" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
                {data.series.map((p, i) => <circle key={p.key} cx={point(i)} cy={y(p.count)} r={data.series.length > 31 ? 1.5 : 3} stroke="#0e7650" fill="#fff" strokeWidth="1.5"><title>{p.label}: {p.count} orders</title></circle>)}
              </svg>
              <div className="flex justify-between gap-1 text-[10px] font-medium text-neutral-500">{labelIndexes.map(i => <span key={i}>{data.series[i]?.label}</span>)}</div>
            </div>
          ) : <div className="grid min-h-[139px] place-items-center text-xs text-neutral-500">{loading ? "Loading trend…" : unavailable ? "Could not load trend" : "No orders in this period"}</div>}
        </div>
      </div>
      <p className="text-[11px] leading-relaxed text-neutral-600">Rates = status quantity ÷ total quantity in the selected platform, account and period, same formula as reconciliation. In-progress orders are included in the total.</p>
    </section>
  );
}
