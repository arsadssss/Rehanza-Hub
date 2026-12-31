"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/apiFetch";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Manual marketplace orders (owner order 17 Dec 2026). rehanza.in orders
 * sync automatically in the Store tab; Amazon / Flipkart / Meesho / Myntra
 * orders are added manually here every day.
 */

const PLATFORMS = ["All", "Amazon", "Flipkart", "Meesho", "Myntra"] as const;
const ACCOUNTS = ["Both", "Rehanza Shop", "Rehanza Lifestyle"] as const;
const STATUSES = [
  "Pending",
  "Ready to Ship",
  "Shipped",
  "Delivered",
  "Cancelled",
  "RTO",
  "Return",
] as const;
const STATUS_FILTERS = ["All Statuses", ...STATUSES] as const;
export const RANGES = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 Days" },
  { key: "month", label: "This Month" },
  { key: "all", label: "All Time" },
] as const;

export type RangeKey = (typeof RANGES)[number]["key"];

interface Order {
  id: number;
  platform: string;
  account: string;
  orderId: string;
  product: string;
  qty: number;
  amount: number;
  status: string;
  orderDate: string;
}

interface Summary {
  date: string;
  todayCount: number;
  todayAmount: number;
  byPlatform: Record<string, { count: number; amount: number }>;
}

export const STATUS_STYLE: Record<string, string> = {
  Pending: "bg-amber-100 text-amber-800",
  "Ready to Ship": "bg-orange-100 text-orange-800",
  Shipped: "bg-blue-100 text-blue-800",
  Delivered: "bg-emerald-100 text-emerald-800",
  Cancelled: "bg-red-100 text-red-800",
  RTO: "bg-purple-100 text-purple-800",
  Return: "bg-rose-100 text-rose-800",
};

export function istDate(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function rangeDates(range: RangeKey): { from?: string; to?: string } {
  const today = istDate();
  switch (range) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const y = istDate(-1);
      return { from: y, to: y };
    }
    case "7d":
      return { from: istDate(-6), to: today };
    case "month":
      return { from: `${today.slice(0, 8)}01`, to: today };
    default:
      return {};
  }
}

export function Pill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition-all",
        active
          ? "bg-[#111111] text-white shadow-lg shadow-black/15"
          : "border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400",
      )}
    >
      {children}
    </button>
  );
}

// Shared orders-table classes (Marketplace + All views). Solid header,
// fixed minimum column widths so words never break mid-word on mobile —
// the table scrolls sideways instead of squeezing columns.
export const ORDERS_TABLE_CLASS = "w-full min-w-[880px] text-left text-sm";
export const ORDERS_HEAD_ROW_CLASS = "bg-[#111111] text-xs uppercase tracking-wide text-white";
export const ORDERS_TH_CLASS = "whitespace-nowrap px-4 py-3 font-semibold";
export const ORDERS_TH_FIRST_CLASS = "whitespace-nowrap px-4 py-3 font-semibold sm:px-5";
export const ORDERS_TH_RIGHT_CLASS = "whitespace-nowrap px-4 py-3 text-right font-semibold";
export const ORDERS_TH_LAST_CLASS = "whitespace-nowrap px-4 py-3 text-right font-semibold sm:px-5";

const emptyForm = () => ({
  platform: "Amazon",
  account: "Rehanza Shop",
  orderId: "",
  product: "",
  qty: "1",
  amount: "",
  status: "Pending",
  orderDate: istDate(),
});

export function MarketplaceOrders() {
  const { toast } = useToast();
  const [platform, setPlatform] = useState<string>("All");
  const [account, setAccount] = useState<string>("Both");
  const [statusFilter, setStatusFilter] = useState<string>("All Statuses");
  const [range, setRange] = useState<RangeKey>("today");
  const [orders, setOrders] = useState<Order[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Order | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { from, to } = rangeDates(range);
      const params = new URLSearchParams();
      if (platform !== "All") params.set("platform", platform);
      if (account !== "Both") params.set("account", account);
      if (statusFilter !== "All Statuses") params.set("status", statusFilter);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      const res = await apiFetch(`/api/marketplace/orders?${params.toString()}`);
      const json = await res.json();
      if (!json.success) throw new Error(json.message || "Could not load orders");
      setOrders(json.orders || []);
      setSummary(json.summary || null);
    } catch (e: any) {
      toast({ title: "Could not load orders", description: e.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [platform, account, statusFilter, range, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredTotal = useMemo(
    () => orders.reduce((sum, o) => sum + o.amount, 0),
    [orders],
  );

  const openAdd = () => {
    setEditing(null);
    setForm({
      ...emptyForm(),
      platform: platform !== "All" ? platform : "Amazon",
      account: account !== "Both" ? account : "Rehanza Shop",
    });
    setFormOpen(true);
  };

  const openEdit = (order: Order) => {
    setEditing(order);
    setForm({
      platform: order.platform,
      account: order.account,
      orderId: order.orderId,
      product: order.product,
      qty: String(order.qty),
      amount: String(order.amount),
      status: order.status,
      orderDate: order.orderDate,
    });
    setFormOpen(true);
  };

  const save = async () => {
    if (!form.orderId.trim()) {
      toast({ title: "Order ID is required", variant: "destructive" });
      return;
    }
    if (!form.product.trim()) {
      toast({ title: "Product / SKU is required", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...(editing ? { id: editing.id } : {}),
        platform: form.platform,
        account: form.account,
        orderId: form.orderId.trim(),
        product: form.product.trim(),
        qty: Number(form.qty || 1),
        amount: Number(form.amount || 0),
        status: form.status,
        orderDate: form.orderDate,
      };
      const res = await apiFetch("/api/marketplace/orders", {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || "Could not save order");
      if (!editing && json.alert) window.dispatchEvent(new CustomEvent('crm-activity',{detail:json.alert}));
      else toast({ title: editing ? "Order updated" : "Order added" });
      setFormOpen(false);
      await load();
    } catch (e: any) {
      toast({ title: "Could not save order", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (order: Order, status: string) => {
    try {
      const res = await apiFetch("/api/marketplace/orders", {
        method: "PUT",
        body: JSON.stringify({ id: order.id, status }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || "Could not update status");
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status } : o)));
    } catch (e: any) {
      toast({ title: "Could not update status", description: e.message, variant: "destructive" });
    }
  };

  const remove = async (order: Order) => {
    try {
      const res = await apiFetch(`/api/marketplace/orders?id=${order.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || "Could not delete order");
      toast({ title: "Order deleted" });
      setDeleteId(null);
      await load();
    } catch (e: any) {
      toast({ title: "Could not delete order", description: e.message, variant: "destructive" });
    }
  };

  const selectClass =
    "h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm font-medium text-neutral-900 outline-none focus:border-neutral-400";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground">
            Marketplace Orders
          </h2>
          <p className="mt-1 text-sm font-semibold text-neutral-600">
            {summary
              ? `Today: ${summary.todayCount} order${summary.todayCount === 1 ? "" : "s"} · ${formatINR(summary.todayAmount)}`
              : "Today: …"}
            {summary &&
              " · " +
                ["Amazon", "Flipkart", "Meesho", "Myntra"]
                  .map((p) => `${p} ${summary.byPlatform[p]?.count || 0}`)
                  .join(" · ")}
          </p>
        </div>
        <Button
          className="rounded-full bg-[#ff5a1f] text-white hover:bg-[#e64d15]"
          onClick={openAdd}
        >
          <Plus className="mr-2 h-4 w-4" /> Add Order
        </Button>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {PLATFORMS.map((p) => (
          <Pill key={p} active={platform === p} onClick={() => setPlatform(p)}>
            {p}
          </Pill>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {ACCOUNTS.map((a) => (
          <Pill key={a} active={account === a} onClick={() => setAccount(a)}>
            {a}
          </Pill>
        ))}
        <span className="mx-1 hidden w-px bg-neutral-200 sm:block" />
        {RANGES.map((r) => (
          <Pill key={r.key} active={range === r.key} onClick={() => setRange(r.key)}>
            {r.label}
          </Pill>
        ))}
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {STATUS_FILTERS.map((s) => (
          <Pill key={s} active={statusFilter === s} onClick={() => setStatusFilter(s)}>
            {s}
          </Pill>
        ))}
      </div>

      <div className="overflow-hidden rounded-3xl border border-neutral-200 bg-white">
        <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3 sm:px-5">
          <p className="text-sm font-bold text-neutral-900">
            {loading ? "Loading…" : `${orders.length} order${orders.length === 1 ? "" : "s"}`}
          </p>
          {!loading && (
            <p className="text-sm font-bold text-neutral-900">{formatINR(filteredTotal)}</p>
          )}
        </div>
        {loading ? (
          <div className="flex items-center justify-center py-16 text-neutral-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading orders…
          </div>
        ) : orders.length === 0 ? (
          <div className="py-16 text-center">
            <p className="font-bold text-neutral-900">No orders found</p>
            <p className="mt-1 text-sm text-neutral-500">
              Add today&apos;s Amazon, Flipkart, Meesho or Myntra order with the Add Order button.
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
                  <th className={ORDERS_TH_CLASS}>Date</th>
                  <th className={ORDERS_TH_LAST_CLASS}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id} className="border-b border-neutral-50 last:border-0">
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
                      <select
                        aria-label="Order status"
                        value={order.status}
                        onChange={(e) => changeStatus(order, e.target.value)}
                        className={cn(
                          "cursor-pointer rounded-full border-0 px-3 py-1 text-xs font-bold outline-none",
                          STATUS_STYLE[order.status] || "bg-neutral-100 text-neutral-800",
                        )}
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-neutral-700">
                      {order.orderDate}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 sm:px-5">
                      {deleteId === order.id ? (
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => remove(order)}
                            className="rounded-full bg-red-600 px-3 py-1.5 text-xs font-bold text-white"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteId(null)}
                            className="rounded-full border border-neutral-200 px-3 py-1.5 text-xs font-bold text-neutral-700"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            aria-label="Edit order"
                            onClick={() => openEdit(order)}
                            className="rounded-full p-2 text-neutral-600 hover:bg-neutral-100"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            aria-label="Delete order"
                            onClick={() => setDeleteId(order.id)}
                            className="rounded-full p-2 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-3xl sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Order" : "Add Order"}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Platform</Label>
              <select
                className={selectClass}
                value={form.platform}
                onChange={(e) => setForm({ ...form, platform: e.target.value })}
              >
                {PLATFORMS.filter((p) => p !== "All").map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Account</Label>
              <select
                className={selectClass}
                value={form.account}
                onChange={(e) => setForm({ ...form, account: e.target.value })}
              >
                {ACCOUNTS.filter((a) => a !== "Both").map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Order ID</Label>
              <Input
                value={form.orderId}
                onChange={(e) => setForm({ ...form, orderId: e.target.value })}
                placeholder="Enter order ID"
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Product / SKU</Label>
              <Input
                value={form.product}
                onChange={(e) => setForm({ ...form, product: e.target.value })}
                placeholder="e.g. Manual Hand Juicer"
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Quantity</Label>
              <Input
                type="number"
                min={1}
                value={form.qty}
                onChange={(e) => setForm({ ...form, qty: e.target.value })}
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Amount (₹)</Label>
              <Input
                type="number"
                min={0}
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="0"
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <select
                className={selectClass}
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Order Date</Label>
              <Input
                type="date"
                value={form.orderDate}
                onChange={(e) => setForm({ ...form, orderDate: e.target.value })}
                className="rounded-xl"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="rounded-full" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button
              className="rounded-full bg-[#ff5a1f] text-white hover:bg-[#e64d15]"
              disabled={saving}
              onClick={save}
            >
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editing ? "Save Changes" : "Add Order"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
