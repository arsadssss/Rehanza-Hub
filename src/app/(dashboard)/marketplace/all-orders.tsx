"use client";

import { FilterSelect } from "@/components/ui/filter-select";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/apiFetch";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  ORDERS_HEAD_ROW_CLASS,
  ORDERS_TABLE_CLASS,
  ORDERS_TH_CLASS,
  ORDERS_TH_FIRST_CLASS,
  ORDERS_TH_LAST_CLASS,
  ORDERS_TH_RIGHT_CLASS,
  RANGES,
  STATUS_STYLE,
  rangeDates,
  type RangeKey,
} from "./marketplace-orders";

/**
 * All Orders (owner order 30 Dec 2026): Rehanza Store (rehanza.in) and
 * Marketplace (Amazon/Flipkart/Meesho/Myntra) orders together in one
 * table, newest first. Read-only — marketplace orders are added/edited
 * in the Marketplace Orders tab, store orders sync automatically.
 * Server-paginated via /api/all-orders (store orders are read across
 * every upstream page there — no 500-order cap).
 */

interface CombinedOrder {
  key: string;
  source: "store" | "marketplace";
  orderId: string;
  product: string;
  qty: number;
  platform: string;
  account: string;
  amount: number;
  status: string;
  date: string; // yyyy-mm-dd, IST
}

const STORE_STATUS: Record<string, { label: string; style: string }> = {
  processing: { label: "Processing", style: STATUS_STYLE.Pending },
  completed: { label: "Completed", style: STATUS_STYLE.Delivered },
  cancelled: { label: "Cancelled", style: STATUS_STYLE.Cancelled },
  refunded: { label: "Refunded", style: "bg-orange-100 text-orange-800" },
  pending: { label: "Pending", style: "bg-neutral-100 text-neutral-800" },
  "on-hold": { label: "On Hold", style: STATUS_STYLE.Pending },
  failed: { label: "Failed", style: STATUS_STYLE.Cancelled },
};

const ACCOUNT_OPTIONS = [
  { value: "all", label: "All Accounts" },
  { value: "Rehanza Shop", label: "Rehanza Shop" },
  { value: "Rehanza Lifestyle", label: "Rehanza Lifestyle" },
  { value: "rehanza.in", label: "Rehanza Store" },
];
const PLATFORM_OPTIONS = [
  { value: "all", label: "All Platforms" },
  ...["Amazon", "Flipkart", "Meesho", "Myntra", "Website"].map((v) => ({ value: v, label: v })),
];
const STATUS_OPTIONS = [
  { value: "all", label: "All Statuses" },
  { value: "not-picked", label: "Not picked (Pending + Ready to Ship)" },
  ...["Upcoming", "Pending", "Ready to Ship", "Shipped", "Delivered", "Processing", "On Hold", "Cancelled", "RTO", "Return", "Refunded", "Failed"]
    .map((v) => ({ value: v, label: v })),
];

export function AllOrders() {
  // QA-14/15: drilldown query (?status=not-picked&range=all) + filters.
  const searchParams = useSearchParams();
  const [range, setRange] = useState<RangeKey>(
    RANGES.some((r) => r.key === searchParams.get("range")) ? (searchParams.get("range") as RangeKey) : "7d"
  );
  const [account, setAccount] = useState(
    ACCOUNT_OPTIONS.some((o) => o.value === searchParams.get("account")) ? (searchParams.get("account") as string) : "all"
  );
  const [status, setStatus] = useState(
    STATUS_OPTIONS.some((o) => o.value === searchParams.get("status")) ? (searchParams.get("status") as string) : "all"
  );
  const [platform, setPlatform] = useState(
    PLATFORM_OPTIONS.some((o) => o.value === searchParams.get("platform")) ? (searchParams.get("platform") as string) : "all"
  );
  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState<CombinedOrder[]>([]);
  const [pagination, setPagination] = useState<{ page: number; total: number; total_pages: number } | null>(null);
  const [totalAmount, setTotalAmount] = useState(0);
  const [today, setToday] = useState<{ count: number; amount: number; store: number; marketplace: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);

  const requestId = useRef(0);
  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const { from, to } = rangeDates(range);
      const params = new URLSearchParams({ page: String(page), per_page: "50" });
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      if (account !== "all") params.set("account", account);
      if (status !== "all") params.set("status", status);
      if (platform !== "all") params.set("platform", platform);
      const res = await apiFetch(`/api/all-orders?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || "Could not load orders");
      if (id !== requestId.current) return;
      setOrders(json.orders || []);
      setPagination(json.pagination || null);
      setTotalAmount(json.totalAmount || 0);
      setToday(json.today || null);
      setErrors(Array.isArray(json.warnings) ? json.warnings : []);
    } catch (e: any) {
      if (id !== requestId.current) return;
      setOrders([]);
      setPagination(null);
      setErrors([e.message || "Could not load orders"]);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [range, page, account, status, platform]);

  useEffect(() => {
    load();
  }, [load]);

  // Pending card drilldown lands on this same page: sync filters from
  // the query when it changes (initial state alone would not update).
  useEffect(() => {
    const qStatus = searchParams.get("status");
    const qRange = searchParams.get("range");
    const qAccount = searchParams.get("account");
    const qPlatform = searchParams.get("platform");
    if (qStatus && STATUS_OPTIONS.some((o) => o.value === qStatus)) setStatus(qStatus);
    if (qRange && RANGES.some((r) => r.key === qRange)) setRange(qRange as RangeKey);
    if (qAccount && ACCOUNT_OPTIONS.some((o) => o.value === qAccount)) setAccount(qAccount);
    if (qPlatform && PLATFORM_OPTIONS.some((o) => o.value === qPlatform)) setPlatform(qPlatform);
    if (qStatus || qRange || qAccount || qPlatform) setPage(1);
  }, [searchParams]);

  const visible = orders;
  const total = totalAmount;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-foreground">All Orders</h2>
        <p className="mt-1 text-sm font-semibold text-neutral-600">
          {loading || !today
            ? "Today: …"
            : `Today: ${today.count} order${today.count === 1 ? "" : "s"} · ${formatINR(today.amount)} · Rehanza Store ${today.store} · Marketplace ${today.marketplace}${account !== "all" || status !== "all" || platform !== "all" ? " · Today line is unfiltered" : ""}`}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <FilterSelect label="Date range" value={range} onChange={(v) => { setRange(v); setPage(1); }}
          options={RANGES.map(r => ({ value: r.key, label: r.label }))} />
        <FilterSelect label="Account" value={account} onChange={(v) => { setAccount(v); setPage(1); }}
          options={ACCOUNT_OPTIONS} />
        <FilterSelect label="Status" value={status} onChange={(v) => { setStatus(v); setPage(1); }}
          options={STATUS_OPTIONS} />
        <FilterSelect label="Platform" value={platform} onChange={(v) => { setPlatform(v); setPage(1); }}
          options={PLATFORM_OPTIONS} />
      </div>

      {errors.length > 0 && (
        <div className="rounded-3xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {errors.join(" · ")}
        </div>
      )}

      <div className="overflow-hidden rounded-3xl border border-neutral-200 bg-white">
        <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3 sm:px-5">
          <p className="text-sm font-bold text-neutral-900">
            {loading ? "Loading…" : `${pagination?.total ?? visible.length} order${(pagination?.total ?? visible.length) === 1 ? "" : "s"}`}
          </p>
          {!loading && <p className="text-sm font-bold text-neutral-900">{formatINR(total)}</p>}
        </div>
        {loading ? (
          <div className="flex items-center justify-center py-16 text-neutral-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading orders…
          </div>
        ) : visible.length === 0 ? (
          <div className="py-16 text-center">
            <p className="font-bold text-neutral-900">No orders found</p>
            <p className="mt-1 text-sm text-neutral-500">
              Store and marketplace orders for this period will appear here together.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className={ORDERS_TABLE_CLASS}>
              <thead>
                <tr className={ORDERS_HEAD_ROW_CLASS}>
                  <th className={ORDERS_TH_FIRST_CLASS}>Order ID</th>
                  <th className={ORDERS_TH_CLASS}>Product</th>
                  <th className={ORDERS_TH_CLASS}>Platform / Account</th>
                  <th className={ORDERS_TH_RIGHT_CLASS}>Amount</th>
                  <th className={ORDERS_TH_CLASS}>Status</th>
                  <th className={ORDERS_TH_LAST_CLASS}>Date</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((order) => (
                  <tr key={order.key} className="border-b border-neutral-50 last:border-0">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-neutral-900 sm:px-5">
                      {order.orderId}
                    </td>
                    <td className="min-w-[240px] px-4 py-3">
                      <span className="font-semibold text-neutral-900">{order.product}</span>
                      <span className="whitespace-nowrap text-neutral-500"> · Qty {order.qty}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-neutral-700">
                      {order.platform}
                      <span className="block text-xs text-neutral-500">{order.account}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-neutral-900">
                      {formatINR(order.amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={cn(
                          "rounded-full px-3 py-1 text-xs font-bold",
                          STATUS_STYLE[order.status] ||
                            Object.values(STORE_STATUS).find((s) => s.label === order.status)?.style ||
                            "bg-neutral-100 text-neutral-800",
                        )}
                      >
                        {order.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-neutral-700 sm:px-5">
                      {order.date}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {pagination && pagination.total_pages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold text-neutral-500">
            Page {pagination.page} of {pagination.total_pages} ({pagination.total} total)
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={loading || pagination.page <= 1}
              onClick={() => setPage(pagination.page - 1)}
              className="text-xs"
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={loading || pagination.page >= pagination.total_pages}
              onClick={() => setPage(pagination.page + 1)}
              className="text-xs"
            >
              Next
            </Button>
          </div>
        </div>
      )}
      <p className="text-xs font-medium text-neutral-500">
        Total excludes Cancelled, RTO, Return, Refunded and Failed orders. Marketplace amount is the recorded order amount; store amount is the WooCommerce order total.
      </p>
    </div>
  );
}
