"use client";

import { FilterSelect } from "@/components/ui/filter-select";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { RehanzaOrder } from "@/lib/rehanza/types";
import {
  ORDERS_HEAD_ROW_CLASS,
  ORDERS_TABLE_CLASS,
  ORDERS_TH_CLASS,
  ORDERS_TH_FIRST_CLASS,
  ORDERS_TH_LAST_CLASS,
  ORDERS_TH_RIGHT_CLASS,
  RANGES,
  STATUS_STYLE,
  istDate,
  rangeDates,
  type RangeKey,
} from "./marketplace-orders";

/**
 * All Orders (owner order 30 Dec 2026): Rehanza Store (rehanza.in) and
 * Marketplace (Amazon/Flipkart/Meesho/Myntra) orders together in one
 * table, newest first. Read-only — marketplace orders are added/edited
 * in the Marketplace Orders tab, store orders sync automatically.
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

function storeOrderDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value.slice(0, 10);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function AllOrders() {
  const [range, setRange] = useState<RangeKey>("7d");
  const [orders, setOrders] = useState<CombinedOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [storeTruncated, setStoreTruncated] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const problems: string[] = [];
    const combined: CombinedOrder[] = [];

    const marketplace = (async () => {
      const res = await apiFetch("/api/marketplace/orders");
      const json = await res.json();
      if (!json.success) throw new Error(json.message || "Could not load marketplace orders");
      for (const o of json.orders || []) {
        combined.push({
          key: `marketplace-${o.id}`,
          source: "marketplace",
          orderId: o.orderId,
          product: o.product,
          qty: o.qty,
          platform: o.platform,
          account: o.account,
          amount: o.amount,
          status: o.status,
          date: o.orderDate,
        });
      }
    })().catch((e: any) => problems.push(e.message || "Could not load marketplace orders"));

    const store = (async () => {
      // Store orders are few; pull up to 5 pages of 100 so All Time is complete.
      for (let page = 1; page <= 5; page++) {
        const res = await apiFetch(`/api/website/orders?page=${page}&per_page=100`);
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.message || "Could not load store orders");
        const rows = (json.data || []) as RehanzaOrder[];
        for (const o of rows) {
          // Same TEST-order hiding as the Rehanza Store tab.
          const name = `${o.customer.first_name} ${o.customer.last_name}`.toLowerCase();
          if (name.includes("test") || o.items.some((i) => i.name.toLowerCase().includes("test order"))) {
            continue;
          }
          combined.push({
            key: `store-${o.id}`,
            source: "store",
            orderId: `#${o.number || o.id}`,
            product: o.items.map((i) => i.name).join(", ") || "—",
            qty: o.items.reduce((sum, i) => sum + i.quantity, 0),
            platform: "Rehanza Store",
            account: "rehanza.in",
            amount: o.total,
            status: STORE_STATUS[o.status]?.label || o.status,
            date: storeOrderDate(o.date_created),
          });
        }
        if (page >= (json.pagination?.total_pages || 1)) break;
        if (page === 5) setStoreTruncated(true);
      }
    })().catch((e: any) => problems.push(e.message || "Could not load store orders"));

    await Promise.all([marketplace, store]);
    combined.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    setOrders(combined);
    setErrors(problems);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const { visible, total, today } = useMemo(() => {
    const { from, to } = rangeDates(range);
    const visible = orders.filter(
      (o) => (!from || o.date >= from) && (!to || o.date <= to),
    );
    const todayKey = istDate();
    const todayRows = orders.filter((o) => o.date === todayKey);
    return {
      visible,
      total: visible.filter(o => !['Cancelled', 'RTO', 'Return', 'Refunded', 'Failed'].includes(o.status)).reduce((sum, o) => sum + o.amount, 0),
      today: {
        count: todayRows.length,
        amount: todayRows.filter(o => !['Cancelled', 'RTO', 'Return', 'Refunded', 'Failed'].includes(o.status)).reduce((sum, o) => sum + o.amount, 0),
        store: todayRows.filter((o) => o.source === "store").length,
        marketplace: todayRows.filter((o) => o.source === "marketplace").length,
      },
    };
  }, [orders, range]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-foreground">All Orders</h2>
        <p className="mt-1 text-sm font-semibold text-neutral-600">
          {loading
            ? "Today: …"
            : `Today: ${today.count} order${today.count === 1 ? "" : "s"} · ${formatINR(today.amount)} · Rehanza Store ${today.store} · Marketplace ${today.marketplace}`}
        </p>
      </div>

      <FilterSelect label="Date range" value={range} onChange={setRange} className="sm:max-w-xs"
        options={RANGES.map(r => ({ value: r.key, label: r.label }))} />

      {storeTruncated && (
        <div className="rounded-3xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
          Store orders are limited to the latest 500 here. Older store orders are not included in this total.
        </div>
      )}
      {errors.length > 0 && (
        <div className="rounded-3xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {errors.join(" · ")}
        </div>
      )}

      <div className="overflow-hidden rounded-3xl border border-neutral-200 bg-white">
        <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3 sm:px-5">
          <p className="text-sm font-bold text-neutral-900">
            {loading ? "Loading…" : `${visible.length} order${visible.length === 1 ? "" : "s"}`}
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
      <p className="text-xs font-medium text-neutral-500">
        Total excludes Cancelled, RTO, Return, Refunded and Failed orders. Marketplace amount is the recorded order amount; store amount is the WooCommerce order total.
      </p>
    </div>
  );
}
