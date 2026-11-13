'use client';

import Image from 'next/image';
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { formatINR } from '@/lib/format';
import { apiFetch } from '@/lib/apiFetch';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import {
  AlertCircle,
  ArrowUpRight,
  Globe,
  Package,
  RefreshCw,
  Search,
  ShoppingCart,
  Users,
} from 'lucide-react';
import type {
  RehanzaCustomer,
  RehanzaOrder,
  RehanzaPagination,
  RehanzaProduct,
  RehanzaSummary,
} from '@/lib/rehanza/types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const STATUS_STYLES: Record<string, string> = {
  processing: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  completed: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  cancelled: 'border-red-500/30 bg-red-500/10 text-red-300',
  refunded: 'border-orange-500/30 bg-orange-500/10 text-orange-300',
  pending: 'border-slate-500/30 bg-slate-500/10 text-slate-300',
  'on-hold': 'border-yellow-500/30 bg-yellow-500/10 text-yellow-300',
  failed: 'border-red-500/30 bg-red-500/10 text-red-300',
};

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        'h-6 px-2 rounded-md font-bold text-[10px] uppercase tracking-wider',
        STATUS_STYLES[status] || STATUS_STYLES.pending
      )}
    >
      {status}
    </Badge>
  );
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return format(date, 'dd MMM yyyy, h:mm a');
}

function formatShortDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return format(date, 'dd MMM yyyy');
}

function fullName(first: string, last: string): string {
  return `${first || ''} ${last || ''}`.trim() || '—';
}

function shippingAddress(order: RehanzaOrder): string {
  const s = order.shipping;
  return (
    [s.address_1, s.address_2, s.city, s.state, s.postcode, s.country]
      .filter(Boolean)
      .join(', ') || '—'
  );
}

function ErrorPanel({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="glass-panel p-4 rounded-2xl border border-red-500/30 bg-red-500/10 text-red-200 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <AlertCircle className="h-5 w-5 text-red-400 shrink-0" />
        <p className="text-sm font-bold">{message}</p>
      </div>
      <Button size="sm" variant="outline" onClick={onRetry} className="glass-button text-xs shrink-0">
        <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
        Retry
      </Button>
    </div>
  );
}

function PaginationControls({
  pagination,
  onPage,
}: {
  pagination: RehanzaPagination | null;
  onPage: (page: number) => void;
}) {
  if (!pagination || pagination.total_pages <= 1) return null;
  return (
    <div className="flex items-center justify-between pt-3">
      <p className="text-xs text-slate-300/70 font-bold">
        Page {pagination.page} of {pagination.total_pages} ({pagination.total} total)
      </p>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={pagination.page <= 1}
          onClick={() => onPage(pagination.page - 1)}
          className="glass-button text-xs"
        >
          Previous
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={pagination.page >= pagination.total_pages}
          onClick={() => onPage(pagination.page + 1)}
          className="glass-button text-xs"
        >
          Next
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function WebsitePage() {
  const [summary, setSummary] = useState<RehanzaSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState('');

  const [orders, setOrders] = useState<RehanzaOrder[]>([]);
  const [ordersPagination, setOrdersPagination] = useState<RehanzaPagination | null>(null);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersStatus, setOrdersStatus] = useState('');
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState('');

  const [products, setProducts] = useState<RehanzaProduct[]>([]);
  const [productsPagination, setProductsPagination] = useState<RehanzaPagination | null>(null);
  const [productsPage, setProductsPage] = useState(1);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState('');

  const [customers, setCustomers] = useState<RehanzaCustomer[]>([]);
  const [customersPagination, setCustomersPagination] = useState<RehanzaPagination | null>(null);
  const [customersPage, setCustomersPage] = useState(1);
  const [customersLoading, setCustomersLoading] = useState(true);
  const [customersError, setCustomersError] = useState('');

  const [detailOrderId, setDetailOrderId] = useState<number | null>(null);
  const [detailOrder, setDetailOrder] = useState<RehanzaOrder | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  // Client-side search (order id, customer name/email, product name) and
  // active tab, initialised from ?search= / ?tab= (e.g. from the header search).
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'orders' | 'products' | 'customers'>('orders');

  const fetchSummary = useCallback(async () => {
    setSummaryLoading(true);
    setSummaryError('');
    try {
      const res = await apiFetch('/api/website/summary');
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Unable to load website summary.');
      setSummary(json.data as RehanzaSummary);
    } catch (error) {
      setSummaryError(error instanceof Error ? error.message : 'Unable to load website summary.');
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  const fetchOrders = useCallback(async (page: number, status: string) => {
    setOrdersLoading(true);
    setOrdersError('');
    try {
      const params = new URLSearchParams({ page: String(page), per_page: '25' });
      if (status) params.set('status', status);
      const res = await apiFetch(`/api/website/orders?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Unable to load orders.');
      setOrders(json.data as RehanzaOrder[]);
      setOrdersPagination(json.pagination as RehanzaPagination);
    } catch (error) {
      setOrdersError(error instanceof Error ? error.message : 'Unable to load orders.');
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  const fetchProducts = useCallback(async (page: number) => {
    setProductsLoading(true);
    setProductsError('');
    try {
      const res = await apiFetch(`/api/website/products?page=${page}&per_page=25`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Unable to load products.');
      setProducts(json.data as RehanzaProduct[]);
      setProductsPagination(json.pagination as RehanzaPagination);
    } catch (error) {
      setProductsError(error instanceof Error ? error.message : 'Unable to load products.');
    } finally {
      setProductsLoading(false);
    }
  }, []);

  const fetchCustomers = useCallback(async (page: number) => {
    setCustomersLoading(true);
    setCustomersError('');
    try {
      const res = await apiFetch(`/api/website/customers?page=${page}&per_page=25`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Unable to load customers.');
      setCustomers(json.data as RehanzaCustomer[]);
      setCustomersPagination(json.pagination as RehanzaPagination);
    } catch (error) {
      setCustomersError(error instanceof Error ? error.message : 'Unable to load customers.');
    } finally {
      setCustomersLoading(false);
    }
  }, []);

  const fetchOrderDetail = useCallback(async (id: number) => {
    setDetailOrderId(id);
    setDetailOrder(null);
    setDetailError('');
    setDetailLoading(true);
    try {
      const res = await apiFetch(`/api/website/orders/${id}`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Unable to load order details.');
      setDetailOrder(json.data as RehanzaOrder);
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : 'Unable to load order details.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  // Read ?search= / ?tab= once on first load (client-only, no SSR dependency).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('search');
    if (q) setSearchQuery(q);
    const tab = params.get('tab');
    if (tab === 'products' || tab === 'customers') setActiveTab(tab);
  }, []);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter((order) => {
      const haystack = [
        String(order.id),
        order.number,
        order.customer.first_name,
        order.customer.last_name,
        order.customer.email,
        ...order.items.map((item) => item.name),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [orders, searchQuery]);

  useEffect(() => {
    fetchOrders(ordersPage, ordersStatus);
  }, [fetchOrders, ordersPage, ordersStatus]);

  useEffect(() => {
    fetchProducts(productsPage);
  }, [fetchProducts, productsPage]);

  useEffect(() => {
    fetchCustomers(customersPage);
  }, [fetchCustomers, customersPage]);

  const refreshAll = useCallback(() => {
    fetchSummary();
    fetchOrders(ordersPage, ordersStatus);
    fetchProducts(productsPage);
    fetchCustomers(customersPage);
  }, [fetchSummary, fetchOrders, fetchProducts, fetchCustomers, ordersPage, ordersStatus, productsPage, customersPage]);

  const statusCounts = summary?.status_counts || {};

  return (
    <div className="p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-indigo-400" />
            <h1 className="text-2xl font-black tracking-tight text-white font-headline">Rehanza Store</h1>
            <Badge
              variant="outline"
              className="glass-pill h-6 px-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 font-bold text-[10px] uppercase tracking-wider text-emerald-300"
            >
              Live API
            </Badge>
          </div>
          <p className="text-sm text-slate-300/80 mt-1">
            Live WordPress / WooCommerce data from rehanza.in — read-only.
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={refreshAll} className="glass-button text-xs">
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Refresh
          </Button>
          <Link
            href="https://rehanza.in"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center h-8 px-3 rounded-xl border border-white/10 bg-slate-900/35 text-xs font-bold text-slate-200 hover:text-white hover:bg-white/5 transition-all"
          >
            Open rehanza.in
            <ArrowUpRight className="h-3.5 w-3.5 ml-1" />
          </Link>
        </div>
      </div>

      {/* Summary */}
      {summaryError ? (
        <ErrorPanel message={summaryError} onRetry={fetchSummary} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="seller-card">
            <CardContent className="p-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-300/70">Orders today</p>
              {summaryLoading ? (
                <Skeleton className="h-8 w-20 mt-2 bg-white/10" />
              ) : (
                <p className="text-2xl font-black text-white mt-1">{summary?.orders_today ?? 0}</p>
              )}
              <p className="text-xs text-slate-300/60 mt-1">{summary?.date || '—'}</p>
            </CardContent>
          </Card>
          <Card className="seller-card">
            <CardContent className="p-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-300/70">Sales today</p>
              {summaryLoading ? (
                <Skeleton className="h-8 w-24 mt-2 bg-white/10" />
              ) : (
                <p className="text-2xl font-black text-white mt-1">{formatINR(summary?.sales_today ?? 0)}</p>
              )}
              <p className="text-xs text-slate-300/60 mt-1">{summary?.currency || 'INR'}</p>
            </CardContent>
          </Card>
          <Card className="seller-card sm:col-span-2">
            <CardContent className="p-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-300/70">Orders by status (today)</p>
              {summaryLoading ? (
                <Skeleton className="h-8 w-40 mt-2 bg-white/10" />
              ) : Object.keys(statusCounts).length === 0 ? (
                <p className="text-sm text-slate-300/70 mt-2">No orders today yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2 mt-2">
                  {Object.entries(statusCounts).map(([status, count]) => (
                    <span key={status} className="inline-flex items-center gap-1.5">
                      <StatusBadge status={status} />
                      <span className="text-sm font-black text-white">{count}</span>
                    </span>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <p className="text-xs text-slate-300/60 -mt-2">
        Search Console impressions/clicks and profit, returns &amp; RTO are not provided by the
        REHANZA API yet — those fields are unavailable, not estimated.
      </p>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)} className="space-y-4">
        <TabsList className="seller-card !rounded-full p-1 h-auto flex-wrap">
          <TabsTrigger value="orders" className="rounded-full px-3 py-2 font-bold text-xs data-[state=active]:bg-gradient-to-r data-[state=active]:from-blue-600 data-[state=active]:to-purple-600 data-[state=active]:text-white data-[state=active]:shadow-[0_8px_20px_rgba(99,102,241,0.45)]">
            <ShoppingCart className="h-3.5 w-3.5 mr-1.5" />
            Orders
          </TabsTrigger>
          <TabsTrigger value="products" className="rounded-full px-3 py-2 font-bold text-xs data-[state=active]:bg-gradient-to-r data-[state=active]:from-blue-600 data-[state=active]:to-purple-600 data-[state=active]:text-white data-[state=active]:shadow-[0_8px_20px_rgba(99,102,241,0.45)]">
            <Package className="h-3.5 w-3.5 mr-1.5" />
            Products
          </TabsTrigger>
          <TabsTrigger value="customers" className="rounded-full px-3 py-2 font-bold text-xs data-[state=active]:bg-gradient-to-r data-[state=active]:from-blue-600 data-[state=active]:to-purple-600 data-[state=active]:text-white data-[state=active]:shadow-[0_8px_20px_rgba(99,102,241,0.45)]">
            <Users className="h-3.5 w-3.5 mr-1.5" />
            Customers
          </TabsTrigger>
        </TabsList>

        {/* Orders */}
        <TabsContent value="orders" className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="website-order-status" className="text-xs font-bold text-slate-300/80">
              Status
            </label>
            <select
              id="website-order-status"
              value={ordersStatus}
              onChange={(e) => {
                setOrdersStatus(e.target.value);
                setOrdersPage(1);
              }}
              className="seller-input h-9 rounded-xl px-3 text-xs font-bold"
            >
              <option value="">All statuses</option>
              <option value="processing">Processing</option>
              <option value="completed">Completed</option>
              <option value="pending">Pending payment</option>
              <option value="on-hold">On hold</option>
              <option value="cancelled">Cancelled</option>
              <option value="refunded">Refunded</option>
              <option value="failed">Failed</option>
            </select>
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Order ID, customer, or product..."
                className="seller-input w-full h-9 rounded-full pl-9 pr-8 text-xs font-medium"
              />
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-sm leading-none"
                >
                  ×
                </button>
              )}
            </div>
            {searchQuery.trim() && !ordersLoading && !ordersError && (
              <span className="text-xs font-bold text-slate-400">
                Showing {filteredOrders.length} of {orders.length} orders
              </span>
            )}
          </div>

          {ordersError ? (
            <ErrorPanel message={ordersError} onRetry={() => fetchOrders(ordersPage, ordersStatus)} />
          ) : ordersLoading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12 w-full rounded-xl bg-white/10" />
              ))}
            </div>
          ) : filteredOrders.length === 0 ? (
            <Card className="seller-card">
              <CardContent className="p-6 text-center text-sm font-bold text-slate-300/80">
                {searchQuery.trim() ? 'No orders match your search.' : 'No orders found.'}
              </CardContent>
            </Card>
          ) : (
            <Card className="seller-card overflow-hidden">
              <div className="overflow-x-auto">
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow className="border-white/10 hover:bg-transparent">
                    <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider">Order</TableHead>
                    <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider">Date</TableHead>
                    <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider">Customer</TableHead>
                    <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider">Status</TableHead>
                    <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredOrders.map((order) => (
                    <TableRow
                      key={order.id}
                      className="border-white/10 hover:bg-white/5 cursor-pointer"
                      onClick={() => fetchOrderDetail(order.id)}
                    >
                      <TableCell className="font-black text-white">#{order.number}</TableCell>
                      <TableCell className="text-slate-200">{formatShortDate(order.date_created)}</TableCell>
                      <TableCell className="text-slate-200">
                        {fullName(order.customer.first_name, order.customer.last_name)}
                        <span className="block text-xs text-slate-300/60">{order.customer.email || '—'}</span>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={order.status} />
                      </TableCell>
                      <TableCell className="text-right font-black text-white">{formatINR(order.total)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>
              <div className="px-4 pb-4">
                <PaginationControls pagination={ordersPagination} onPage={setOrdersPage} />
              </div>
            </Card>
          )}
        </TabsContent>

        {/* Products */}
        <TabsContent value="products" className="space-y-3">
          {productsError ? (
            <ErrorPanel message={productsError} onRetry={() => fetchProducts(productsPage)} />
          ) : productsLoading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12 w-full rounded-xl bg-white/10" />
              ))}
            </div>
          ) : products.length === 0 ? (
            <Card className="seller-card">
              <CardContent className="p-6 text-center text-sm font-bold text-slate-300/80">
                No products found.
              </CardContent>
            </Card>
          ) : (
            <Card className="seller-card overflow-hidden">
              <div className="overflow-x-auto">
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow className="border-white/10 hover:bg-transparent">
                    <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider">Product</TableHead>
                    <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider">SKU</TableHead>
                    <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider">Type</TableHead>
                    <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider text-right">Price</TableHead>
                    <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider text-right">Stock</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {products.map((product) => (
                    <TableRow key={product.id} className="border-white/10 hover:bg-white/5">
                      <TableCell className="text-slate-200">
                        <span className="flex items-center gap-3">
                          {product.image ? (
                            <Image
                              src={product.image}
                              alt={product.name}
                              width={40}
                              height={40}
                              className="h-10 w-10 rounded-lg object-cover shrink-0"
                            />
                          ) : (
                            <span className="h-10 w-10 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                              <Package className="h-4 w-4 text-slate-300" />
                            </span>
                          )}
                          <span>
                            <span className="block font-bold text-white">{product.name}</span>
                            <Link
                              href={product.permalink}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-indigo-300 hover:text-white"
                            >
                              View on rehanza.in
                            </Link>
                          </span>
                        </span>
                      </TableCell>
                      <TableCell className="text-slate-200">{product.sku || '—'}</TableCell>
                      <TableCell className="text-slate-200">{product.type}</TableCell>
                      <TableCell className="text-right font-black text-white">
                        {formatINR(product.price)}
                        {product.sale_price > 0 && product.regular_price > product.sale_price && (
                          <span className="block text-xs font-bold text-slate-300/60 line-through">
                            {formatINR(product.regular_price)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-slate-200">
                        {product.stock_status}
                        {product.stock_quantity !== null && (
                          <span className="block text-xs text-slate-300/60">{product.stock_quantity} units</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>
              <div className="px-4 pb-4">
                <PaginationControls pagination={productsPagination} onPage={setProductsPage} />
              </div>
            </Card>
          )}
        </TabsContent>

        {/* Customers */}
        <TabsContent value="customers" className="space-y-3">
          {customersError ? (
            <ErrorPanel message={customersError} onRetry={() => fetchCustomers(customersPage)} />
          ) : customersLoading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12 w-full rounded-xl bg-white/10" />
              ))}
            </div>
          ) : customers.length === 0 ? (
            <Card className="seller-card">
              <CardContent className="p-6 text-center text-sm font-bold text-slate-300/80">
                No customers found.
              </CardContent>
            </Card>
          ) : (
            <Card className="seller-card overflow-hidden">
              <div className="overflow-x-auto">
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow className="border-white/10 hover:bg-transparent">
                    <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider">Customer</TableHead>
                    <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider">Email</TableHead>
                    <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider">Phone</TableHead>
                    <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider">City</TableHead>
                    <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider">Registered</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {customers.map((customer) => (
                    <TableRow key={customer.id} className="border-white/10 hover:bg-white/5">
                      <TableCell className="font-bold text-white">
                        {fullName(customer.first_name, customer.last_name)}
                      </TableCell>
                      <TableCell className="text-slate-200">{customer.email}</TableCell>
                      <TableCell className="text-slate-200">{customer.phone || '—'}</TableCell>
                      <TableCell className="text-slate-200">
                        {customer.city || '—'}
                        {customer.state ? `, ${customer.state}` : ''}
                      </TableCell>
                      <TableCell className="text-slate-200">{formatShortDate(customer.registered)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>
              <div className="px-4 pb-4">
                <PaginationControls pagination={customersPagination} onPage={setCustomersPage} />
              </div>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Order detail dialog */}
      <Dialog
        open={detailOrderId !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDetailOrderId(null);
            setDetailOrder(null);
            setDetailError('');
          }
        }}
      >
        <DialogContent className="glass-panel bg-slate-950/95 border border-white/10 text-white max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-headline font-black">
              Order {detailOrder ? `#${detailOrder.number}` : detailOrderId ? `#${detailOrderId}` : ''}
            </DialogTitle>
            <DialogDescription className="text-slate-300/70">
              Live order from rehanza.in — read-only.
            </DialogDescription>
          </DialogHeader>
          {detailLoading ? (
            <div className="space-y-2 py-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-10 w-full rounded-xl bg-white/10" />
              ))}
            </div>
          ) : detailError ? (
            <ErrorPanel message={detailError} onRetry={() => detailOrderId !== null && fetchOrderDetail(detailOrderId)} />
          ) : detailOrder ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge status={detailOrder.status} />
                <span className="text-sm text-slate-200">{formatDate(detailOrder.date_created)}</span>
                <span className="text-sm text-slate-200">{detailOrder.payment_method_title}</span>
                <span className="text-lg font-black text-white ml-auto">{formatINR(detailOrder.total)}</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-300/70">Billing contact</p>
                  <p className="font-bold text-white mt-1">
                    {fullName(detailOrder.customer.first_name, detailOrder.customer.last_name)}
                  </p>
                  <p className="text-sm text-slate-200">{detailOrder.customer.email || '—'}</p>
                  <p className="text-sm text-slate-200">{detailOrder.customer.phone || '—'}</p>
                  <p className="text-xs text-slate-300/60 mt-2">
                    Billing address is not provided by the REHANZA API.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-300/70">Shipping address</p>
                  <p className="font-bold text-white mt-1">
                    {fullName(detailOrder.shipping.first_name, detailOrder.shipping.last_name)}
                  </p>
                  <p className="text-sm text-slate-200">{shippingAddress(detailOrder)}</p>
                </div>
              </div>

              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-300/70 mb-2">Items</p>
                <Table>
                  <TableHeader>
                    <TableRow className="border-white/10 hover:bg-transparent">
                      <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider">Item</TableHead>
                      <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider">SKU</TableHead>
                      <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider text-right">Qty</TableHead>
                      <TableHead className="text-slate-300/80 font-black text-[10px] uppercase tracking-wider text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detailOrder.items.map((item) => (
                      <TableRow key={item.item_id} className="border-white/10 hover:bg-transparent">
                        <TableCell className="text-slate-200">{item.name}</TableCell>
                        <TableCell className="text-slate-200">{item.sku || '—'}</TableCell>
                        <TableCell className="text-right text-slate-200">{item.quantity}</TableCell>
                        <TableCell className="text-right font-bold text-white">{formatINR(item.total)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-1 text-sm">
                <p className="flex justify-between"><span className="text-slate-300/70">Subtotal</span><span className="font-bold text-white">{formatINR(detailOrder.subtotal)}</span></p>
                <p className="flex justify-between"><span className="text-slate-300/70">Shipping</span><span className="font-bold text-white">{formatINR(detailOrder.shipping_total)}</span></p>
                <p className="flex justify-between"><span className="text-slate-300/70">Tax</span><span className="font-bold text-white">{formatINR(detailOrder.tax_total)}</span></p>
                <p className="flex justify-between"><span className="text-slate-300/70">Discount</span><span className="font-bold text-white">{formatINR(detailOrder.discount_total)}</span></p>
                <p className="flex justify-between border-t border-white/10 pt-2"><span className="text-slate-300/70">Total</span><span className="font-black text-white">{formatINR(detailOrder.total)}</span></p>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
