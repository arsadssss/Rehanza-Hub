'use client';

import Image from 'next/image';
import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { formatINR } from '@/lib/format';
import { apiFetch } from '@/lib/apiFetch';
import { Badge } from '@/components/ui/badge';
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
  BarChart2,
  Eye,
  MoreHorizontal,
  Package,
  RefreshCw,
  RotateCcw,
  Settings,
  ShoppingCart,
  Store,
  Users,
  Wallet,
} from 'lucide-react';
import type { RehanzaOrder, RehanzaProduct } from '@/lib/rehanza/types';

// Tabs are real links, not fake in-page content:
// Orders → store page; Returns & RTO / Analytics → reconciliation (the real
// returns & RTO home); Payments → payments; Customers → store customers tab;
// Settings → settings.
const PANEL_TABS = [
  { label: 'Orders', href: '/website', icon: ShoppingCart, active: true },
  { label: 'Returns & RTO', href: '/reconciliation', icon: RotateCcw, active: false },
  { label: 'Payments', href: '/payments', icon: Wallet, active: false },
  { label: 'Customers', href: '/website?tab=customers', icon: Users, active: false },
  { label: 'Analytics', href: '/reconciliation', icon: BarChart2, active: false },
  { label: 'Settings', href: '/settings', icon: Settings, active: false },
];

const STATUS_STYLES: Record<string, string> = {
  processing: 'border-blue-500/30 bg-blue-500/10 text-blue-300',
  completed: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  cancelled: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  refunded: 'border-orange-500/30 bg-orange-500/10 text-orange-300',
  pending: 'border-slate-500/30 bg-slate-500/10 text-slate-300',
  'on-hold': 'border-yellow-500/30 bg-yellow-500/10 text-yellow-300',
  failed: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
};

function formatOrderDate(value: string | null): { date: string; time: string } {
  if (!value) return { date: '—', time: '' };
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return { date: '—', time: '' };
  return {
    date: format(d, 'dd MMM yyyy'),
    time: format(d, 'hh:mm a'),
  };
}

function paymentBadge(order: RehanzaOrder): { label: string; className: string } {
  if (order.payment_method === 'cod') {
    return { label: 'COD', className: 'border-purple-500/30 bg-purple-500/10 text-purple-300' };
  }
  return {
    label: order.payment_method_title || order.payment_method || '—',
    className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  };
}

/**
 * Rehanza Store / Orders panel — a live preview of the newest website
 * orders from the REHANZA Commerce API. Every row is real data; product
 * thumbnails come from the live products endpoint, matched by product_id.
 */
export function WebsiteOrdersPanel() {
  const [orders, setOrders] = useState<RehanzaOrder[]>([]);
  const [productImages, setProductImages] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchPanel = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ordersRes, productsRes] = await Promise.all([
        apiFetch('/api/website/orders?page=1&per_page=5'),
        apiFetch('/api/website/products?page=1&per_page=100'),
      ]);
      const ordersJson = await ordersRes.json();
      if (!ordersRes.ok || !ordersJson.success) {
        throw new Error(ordersJson.message || 'Unable to load store orders.');
      }
      setOrders(ordersJson.data as RehanzaOrder[]);
      if (productsRes.ok) {
        const productsJson = await productsRes.json();
        if (productsJson.success && Array.isArray(productsJson.data)) {
          const map: Record<number, string> = {};
          for (const p of productsJson.data as RehanzaProduct[]) {
            if (p.image) map[p.id] = p.image;
          }
          setProductImages(map);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load store orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPanel();
  }, [fetchPanel]);

  return (
    <section className="space-y-3">
      <Card className="seller-card relative overflow-hidden">
        <CardContent className="p-5 sm:p-6">
          {/* Panel header */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="seller-icon-chip h-11 w-11 shrink-0 bg-gradient-to-br from-blue-600 to-purple-600">
                <Store className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-headline text-xl font-black tracking-tight text-white">
                  Rehanza Store / Orders
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 font-medium">
                  Manage customer orders from your REHANZA store (WooCommerce).
                </p>
              </div>
            </div>
            <Link
              href="/website"
              className="text-xs text-indigo-300 hover:text-white font-bold flex items-center gap-1 transition-colors"
            >
              <span>View all orders</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Tabs — real destinations */}
          <div className="flex flex-wrap gap-2 mt-5">
            {PANEL_TABS.map((tab) => (
              <Link
                key={tab.label}
                href={tab.href}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold transition-all',
                  tab.active
                    ? 'seller-btn-gradient'
                    : 'border border-white/10 bg-white/[0.03] text-slate-300 hover:text-white hover:bg-white/[0.07]'
                )}
              >
                <tab.icon className="h-3.5 w-3.5" />
                {tab.label}
              </Link>
            ))}
          </div>

          {/* Orders preview */}
          <div className="mt-5">
            {error ? (
              <div className="p-4 rounded-2xl border border-red-500/30 bg-red-500/10 text-red-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <AlertCircle className="h-5 w-5 text-red-400 shrink-0" />
                  <p className="text-sm font-bold">{error}</p>
                </div>
                <Button size="sm" variant="outline" onClick={fetchPanel} className="glass-button text-xs shrink-0">
                  <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                  Retry
                </Button>
              </div>
            ) : loading ? (
              <div className="space-y-2">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-14 w-full rounded-xl bg-white/10" />
                ))}
              </div>
            ) : orders.length === 0 ? (
              <p className="py-10 text-center text-sm font-bold text-slate-400">
                No orders found.
              </p>
            ) : (
              <div className="overflow-x-auto -mx-1 px-1">
                <table className="seller-table w-full min-w-[760px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/10">
                      <th className="py-3 pr-4 text-[10px] font-black uppercase tracking-wider text-slate-400">Order ID</th>
                      <th className="py-3 pr-4 text-[10px] font-black uppercase tracking-wider text-slate-400">Customer</th>
                      <th className="py-3 pr-4 text-[10px] font-black uppercase tracking-wider text-slate-400">Products</th>
                      <th className="py-3 pr-4 text-[10px] font-black uppercase tracking-wider text-slate-400 text-right">Amount</th>
                      <th className="py-3 pr-4 text-[10px] font-black uppercase tracking-wider text-slate-400">Payment</th>
                      <th className="py-3 pr-4 text-[10px] font-black uppercase tracking-wider text-slate-400">Status</th>
                      <th className="py-3 pr-4 text-[10px] font-black uppercase tracking-wider text-slate-400">Date</th>
                      <th className="py-3 text-[10px] font-black uppercase tracking-wider text-slate-400 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((order) => {
                      const firstItem = order.items[0];
                      const thumb = firstItem ? productImages[firstItem.product_id] : undefined;
                      const { date, time } = formatOrderDate(order.date_created);
                      const pay = paymentBadge(order);
                      return (
                        <tr key={order.id} className="border-b border-white/[0.06]">
                          <td className="py-3.5 pr-4 font-black text-white whitespace-nowrap">#{order.number}</td>
                          <td className="py-3.5 pr-4">
                            <span className="block text-sm font-bold text-white">
                              {`${order.customer.first_name || ''} ${order.customer.last_name || ''}`.trim() || '—'}
                            </span>
                            <span className="block text-xs text-slate-400">{order.customer.email || '—'}</span>
                          </td>
                          <td className="py-3.5 pr-4">
                            {firstItem ? (
                              <span className="flex items-center gap-2.5">
                                {thumb ? (
                                  <Image
                                    src={thumb}
                                    alt={firstItem.name}
                                    width={36}
                                    height={36}
                                    className="h-9 w-9 rounded-lg object-cover shrink-0 ring-1 ring-white/10"
                                  />
                                ) : (
                                  <span className="h-9 w-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                                    <Package className="h-4 w-4 text-slate-300" />
                                  </span>
                                )}
                                <span>
                                  <span className="block text-sm font-bold text-white leading-tight">{firstItem.name}</span>
                                  <span className="block text-xs text-slate-400">
                                    Qty: {firstItem.quantity}
                                    {order.items.length > 1 ? ` · +${order.items.length - 1} more` : ''}
                                  </span>
                                </span>
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3.5 pr-4 text-right font-black text-white whitespace-nowrap">
                            {formatINR(order.total)}
                          </td>
                          <td className="py-3.5 pr-4">
                            <Badge variant="outline" className={cn('h-6 px-2 rounded-md font-bold text-[10px] uppercase tracking-wider', pay.className)}>
                              {pay.label}
                            </Badge>
                          </td>
                          <td className="py-3.5 pr-4">
                            <Badge
                              variant="outline"
                              className={cn(
                                'h-6 px-2 rounded-md font-bold text-[10px] uppercase tracking-wider',
                                STATUS_STYLES[order.status] || STATUS_STYLES.pending
                              )}
                            >
                              {order.status}
                            </Badge>
                          </td>
                          <td className="py-3.5 pr-4 whitespace-nowrap">
                            <span className="block text-sm text-slate-200">{date}</span>
                            <span className="block text-xs text-slate-400">{time}</span>
                          </td>
                          <td className="py-3.5 text-right whitespace-nowrap">
                            <Link
                              href="/website"
                              title="View order on the Rehanza Store page"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                            >
                              <Eye className="h-4 w-4" />
                            </Link>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  title="More actions"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="bg-slate-950 border-white/10 text-slate-200 shadow-2xl rounded-xl p-1">
                                <DropdownMenuItem asChild>
                                  <Link href="/website" className="text-xs px-2.5 py-2 rounded-lg hover:bg-white/5 cursor-pointer">
                                    Open on Rehanza Store page
                                  </Link>
                                </DropdownMenuItem>
                                <DropdownMenuItem asChild>
                                  <a
                                    href={`https://rehanza.in/wp-admin/post.php?post=${order.id}&action=edit`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-xs px-2.5 py-2 rounded-lg hover:bg-white/5 cursor-pointer"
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
    </section>
  );
}
