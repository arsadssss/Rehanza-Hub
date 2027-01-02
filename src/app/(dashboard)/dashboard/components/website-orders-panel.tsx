'use client';

import Image from 'next/image';
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { formatINR } from '@/lib/format';
import { apiFetch } from '@/lib/apiFetch';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import {
  AlertCircle,
  ArrowUpRight,
  Eye,
  Globe,
  ListFilter,
  MoreHorizontal,
  Package,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { RehanzaOrder, RehanzaProduct, RehanzaSummary } from '@/lib/rehanza/types';

const STATUS_DOTS: Record<string, string> = {
  processing: 'bg-blue-500',
  completed: 'bg-emerald-500',
  cancelled: 'bg-rose-500',
  refunded: 'bg-[#9b742d]',
  pending: 'bg-zinc-400',
  'on-hold': 'bg-yellow-500',
  failed: 'bg-rose-500',
};

function formatOrderDate(value: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).format(d);
}

// Same TEST-order rule as the Store tab (isTestStoreOrder server-side):
// test rows are hidden on the dashboard too, so both views agree.
function isTestOrder(order: RehanzaOrder): boolean {
  const name = `${order.customer.first_name || ''} ${order.customer.last_name || ''}`.toLowerCase();
  return name.includes('test') || order.items.some((i) => i.name.toLowerCase().includes('test order'));
}

function paymentLabel(order: RehanzaOrder): string {
  if (order.payment_method === 'cod') return 'COD';
  return order.payment_method_title || order.payment_method || '—';
}

/**
 * Recent Activities (reference table card) — live preview of the newest
 * website orders from the REHANZA Commerce API, with today summary line,
 * client-side search + status filter over the shown rows.
 */
export function WebsiteOrdersPanel() {
  const [orders, setOrders] = useState<RehanzaOrder[]>([]);
  const [productImages, setProductImages] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  // Merged from WebsiteToday (Phase 2): today summary strip
  const [todaySummary, setTodaySummary] = useState<RehanzaSummary | null>(null);
  const [todayLoading, setTodayLoading] = useState(true);
  const [todayAvailable, setTodayAvailable] = useState(true);

  const panelVersion = useRef(0);
  const fetchPanel = useCallback(async () => {
    const version = ++panelVersion.current;
    const current = () => version === panelVersion.current;
    setLoading(true);
    setError('');
    // Product thumbnails are optional and must never hold up live order rows.
    void apiFetch('/api/website/products?page=1&per_page=100')
      .then(async res => res.ok ? res.json() : null)
      .then(productsJson => {
        if (!current() || !productsJson?.success || !Array.isArray(productsJson.data)) return;
        const map: Record<number, string> = {};
        for (const p of productsJson.data as RehanzaProduct[]) {
          if (p.image) map[p.id] = p.image;
        }
        setProductImages(map);
      })
      .catch(() => { /* rows still display their existing fallback icon */ });
    try {
      const ordersRes = await apiFetch('/api/website/orders?page=1&per_page=25');
      const ordersJson = await ordersRes.json();
      if (!ordersRes.ok || !ordersJson.success) {
        throw new Error(ordersJson.message || 'Unable to load store orders.');
      }
      if (current()) setOrders((ordersJson.data as RehanzaOrder[]).filter((o) => !isTestOrder(o)));
    } catch (err) {
      if (current()) setError(err instanceof Error ? err.message : 'Unable to load store orders.');
    } finally {
      if (current()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPanel();
    return () => { panelVersion.current++; };
  }, [fetchPanel]);

  // Today summary (merged WebsiteToday) — independent failure, never breaks panel
  useEffect(() => {
    let cancelled = false;
    async function loadToday() {
      try {
        const res = await apiFetch('/api/website/summary');
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok || !json.success) {
          setTodayAvailable(false);
          return;
        }
        const data = json.data as RehanzaSummary;
        const statusCounts = Array.isArray(data.status_counts) ? {} : data.status_counts || {};
        setTodaySummary({ ...data, status_counts: statusCounts });
      } catch {
        if (!cancelled) setTodayAvailable(false);
      } finally {
        if (!cancelled) setTodayLoading(false);
      }
    }
    loadToday();
    return () => {
      cancelled = true;
    };
  }, []);

  const statuses = useMemo(
    () => Array.from(new Set(orders.map((o) => o.status))),
    [orders]
  );

  const visibleOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = orders.filter((order) => {
      if (statusFilter !== 'all' && order.status !== statusFilter) return false;
      if (!q) return true;
      const customer = `${order.customer.first_name || ''} ${order.customer.last_name || ''}`.toLowerCase();
      const product = (order.items[0]?.name || '').toLowerCase();
      return (
        String(order.number).toLowerCase().includes(q) ||
        customer.includes(q) ||
        product.includes(q) ||
        order.status.toLowerCase().includes(q)
      );
    });
    return q || statusFilter !== 'all' ? filtered : filtered.slice(0, 5);
  }, [orders, search, statusFilter]);

  const toggleSelected = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <Card className="relative h-full overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_16px_40px_rgba(16,16,16,0.10)]">
      <CardContent className="p-5 sm:p-6">
        {/* Header: title left, search + filter right (reference) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-lg font-black tracking-tight text-foreground">
              Recent Activities
            </h2>
            <p className="mt-0.5 text-xs font-medium text-muted-foreground">
              Latest 25 orders from your Rehanza Store (WooCommerce) · search covers these 25
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 rounded-full border border-border bg-muted/40 px-3.5 py-2 transition-all focus-within:border-primary/50 focus-within:bg-card">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search"
                className="w-28 bg-transparent text-sm font-semibold text-foreground outline-none placeholder:text-muted-foreground sm:w-36"
              />
            </label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-bold transition-all',
                    statusFilter !== 'all'
                      ? 'border-[#111111] bg-[#111111] text-white'
                      : 'border-border bg-muted/40 text-foreground hover:bg-muted'
                  )}
                >
                  {statusFilter === 'all' ? 'Filter' : statusFilter}
                  <ListFilter className="h-4 w-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="rounded-xl border-border bg-card p-1 text-foreground shadow-2xl">
                <DropdownMenuItem
                  onClick={() => setStatusFilter('all')}
                  className="cursor-pointer rounded-lg px-2.5 py-2 text-xs font-bold capitalize hover:bg-muted/60"
                >
                  All statuses
                </DropdownMenuItem>
                {statuses.map((status) => (
                  <DropdownMenuItem
                    key={status}
                    onClick={() => setStatusFilter(status)}
                    className="cursor-pointer rounded-lg px-2.5 py-2 text-xs font-bold capitalize hover:bg-muted/60"
                  >
                    <span className={cn('mr-2 h-2 w-2 rounded-full', STATUS_DOTS[status] || STATUS_DOTS.pending)} />
                    {status}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Link
              href="/marketplace?tab=store"
              className="flex items-center gap-1 text-xs font-black text-primary transition-colors hover:opacity-80"
            >
              View all <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Today summary line */}
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-xs">
          <span className="flex items-center gap-1.5 font-bold text-foreground">
            <Globe className="h-3.5 w-3.5 text-primary" /> Rehanza.in — Today
          </span>
          {todayLoading ? (
            <Skeleton className="h-4 w-40 bg-muted" />
          ) : !todayAvailable || !todaySummary ? (
            <span className="font-semibold text-muted-foreground">
              Website data unavailable — check the server API configuration.
            </span>
          ) : (
            <>
              <span className="font-semibold text-muted-foreground">
                Orders today: <span className="font-black text-foreground">{todaySummary.orders_today}</span>
              </span>
              <span className="font-semibold text-muted-foreground">
                Sales today: <span className="font-black text-foreground">{formatINR(todaySummary.sales_today)}</span>
              </span>
              {Object.entries(todaySummary.status_counts).map(([status, count]) => (
                <span key={status} className="font-semibold capitalize text-muted-foreground">
                  {status}: <span className="font-black text-foreground">{count}</span>
                </span>
              ))}
            </>
          )}
        </div>

        {/* Activities table */}
        <div className="mt-4">
          {error ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-red-700">
              <div className="flex items-center gap-3">
                <AlertCircle className="h-5 w-5 shrink-0 text-red-500" />
                <p className="text-sm font-bold">{error}</p>
              </div>
              <Button size="sm" variant="outline" onClick={fetchPanel} className="shrink-0 text-xs">
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Retry
              </Button>
            </div>
          ) : loading ? (
            <div className="space-y-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-14 w-full rounded-xl bg-muted" />
              ))}
            </div>
          ) : visibleOrders.length === 0 ? (
            <p className="py-10 text-center text-sm font-bold text-muted-foreground">
              {orders.length === 0 ? 'No orders found.' : 'No orders match your search/filter.'}
            </p>
          ) : (
            <div className="-mx-1 overflow-x-auto px-1">
              <table className="w-full min-w-[720px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-border">
                    <th className="w-10 py-3 pr-2" />
                    <th className="py-3 pr-4 text-[11px] font-bold text-muted-foreground">Order ID</th>
                    <th className="py-3 pr-4 text-[11px] font-bold text-muted-foreground">Activity</th>
                    <th className="py-3 pr-4 text-[11px] font-bold text-muted-foreground">Price</th>
                    <th className="py-3 pr-4 text-[11px] font-bold text-muted-foreground">Status</th>
                    <th className="py-3 pr-4 text-[11px] font-bold text-muted-foreground">Date</th>
                    <th className="w-16 py-3 text-right text-[11px] font-bold text-muted-foreground" />
                  </tr>
                </thead>
                <tbody>
                  {visibleOrders.map((order) => {
                    const firstItem = order.items[0];
                    const thumb = firstItem ? productImages[firstItem.product_id] : undefined;
                    const customerName =
                      `${order.customer.first_name || ''} ${order.customer.last_name || ''}`.trim() || '—';
                    const isSelected = selected.has(order.id);
                    return (
                      <tr
                        key={order.id}
                        className={cn(
                          'border-b border-border/60 transition-colors hover:bg-muted/40',
                          isSelected && 'bg-primary/5'
                        )}
                      >
                        <td className="py-3.5 pr-2">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelected(order.id)}
                            aria-label={`Select order ${order.number}`}
                            className="h-4 w-4 cursor-pointer rounded accent-[#111111]"
                          />
                        </td>
                        <td className="whitespace-nowrap py-3.5 pr-4 text-sm font-bold text-foreground">
                          #{order.number}
                        </td>
                        <td className="max-w-[280px] py-3.5 pr-4">
                          <span className="flex items-center gap-2.5">
                            {thumb ? (
                              <Image
                                src={thumb}
                                alt={firstItem?.name || 'Product'}
                                width={36}
                                height={36}
                                className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-border"
                              />
                            ) : (
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                                <Package className="h-4 w-4 text-muted-foreground" />
                              </span>
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-bold leading-tight text-foreground">
                                {firstItem?.name || 'Order'}
                                {order.items.length > 1 ? ` +${order.items.length - 1} more` : ''}
                              </span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {customerName}
                                {firstItem ? ` · Qty ${firstItem.quantity}` : ''}
                              </span>
                            </span>
                          </span>
                        </td>
                        <td className="whitespace-nowrap py-3.5 pr-4">
                          <span className="block text-sm font-black text-foreground">{formatINR(order.total)}</span>
                          <span className="block text-[11px] font-semibold text-muted-foreground">
                            {paymentLabel(order)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap py-3.5 pr-4">
                          <span className="flex items-center gap-1.5 text-sm font-bold capitalize text-foreground">
                            <span className={cn('h-2 w-2 rounded-full', STATUS_DOTS[order.status] || STATUS_DOTS.pending)} />
                            {order.status}
                          </span>
                        </td>
                        <td className="whitespace-nowrap py-3.5 pr-4 text-sm font-medium text-muted-foreground">
                          {formatOrderDate(order.date_created)}
                        </td>
                        <td className="whitespace-nowrap py-3.5 text-right">
                          <Link
                            href="/marketplace?tab=store"
                            title="View order in the Rehanza Store tab"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          >
                            <Eye className="h-4 w-4" />
                          </Link>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                title="More actions"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="rounded-xl border-border bg-card p-1 text-foreground shadow-2xl">
                              <DropdownMenuItem asChild>
                                <Link href="/marketplace?tab=store" className="cursor-pointer rounded-lg px-2.5 py-2 text-xs hover:bg-muted/60">
                                  Open in Rehanza Store tab
                                </Link>
                              </DropdownMenuItem>
                              <DropdownMenuItem asChild>
                                <a
                                  href={`https://rehanza.in/wp-admin/post.php?post=${order.id}&action=edit`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="cursor-pointer rounded-lg px-2.5 py-2 text-xs hover:bg-muted/60"
                                >
                                  Open in WordPress Admin
                                </a>
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
