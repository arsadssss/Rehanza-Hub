'use client';

import { FilterSelect } from "@/components/ui/filter-select";

import Image from 'next/image';
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { format } from 'date-fns';
import { formatINR } from '@/lib/format';
import { apiFetch, clearApiFetchCache } from '@/lib/apiFetch';
import { Input } from '@/components/ui/input';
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
import { Tabs, TabsContent } from '@/components/ui/tabs';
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
  processing: 'border-amber-500/30 bg-amber-500/10 text-amber-700',
  completed: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700',
  cancelled: 'border-red-500/30 bg-red-500/10 text-red-700',
  refunded: 'border-[#9b742d]/30 bg-[#9b742d]/10 text-[#785616]',
  pending: 'border-border bg-muted text-muted-foreground',
  'on-hold': 'border-amber-500/30 bg-amber-500/10 text-yellow-700',
  failed: 'border-red-500/30 bg-red-500/10 text-red-700',
};

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        'h-6 px-2.5 rounded-full font-bold text-[10px] uppercase tracking-wider',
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
  return new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).format(date);
}

function formatShortDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return format(date, 'dd MMM yyyy');
}

const STOCK_LABELS: Record<string,string> = { instock:'In Stock', outofstock:'Out of Stock', onbackorder:'On Backorder' };
const TYPE_LABELS: Record<string,string> = { simple:'Simple', variable:'Variable', grouped:'Grouped', external:'External' };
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
    <div className="p-4 rounded-[1.5rem] border border-red-500/30 bg-red-500/10 text-red-700 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <AlertCircle className="h-5 w-5 text-red-600 shrink-0" />
        <p className="text-sm font-bold">{message}</p>
      </div>
      <Button size="sm" variant="outline" onClick={onRetry} className="text-xs shrink-0">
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
      <p className="text-xs text-muted-foreground font-bold">
        Page {pagination.page} of {pagination.total_pages} ({pagination.total} total)
      </p>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={pagination.page <= 1}
          onClick={() => onPage(pagination.page - 1)}
          className="text-xs"
        >
          Previous
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={pagination.page >= pagination.total_pages}
          onClick={() => onPage(pagination.page + 1)}
          className="text-xs"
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

export function WebsiteStoreContent() {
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
  const [customerSearch, setCustomerSearch] = useState('');

  const [detailOrderId, setDetailOrderId] = useState<number | null>(null);
  const [detailOrder, setDetailOrder] = useState<RehanzaOrder | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  // Server-side search across ALL store orders (order id, customer
  // name/email/phone, product name/SKU) — debounced into ordersSearch.
  // Initialised from ?search= (global header search).
  const [searchQuery, setSearchQuery] = useState('');
  const [ordersSearch, setOrdersSearch] = useState('');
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

  const fetchOrders = useCallback(async (page: number, status: string, search: string) => {
    setOrdersLoading(true);
    setOrdersError('');
    try {
      const params = new URLSearchParams({ page: String(page), per_page: '25' });
      if (status) params.set('status', status);
      if (search.trim()) params.set('search', search.trim());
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

  // React to ?search= / ?tab= (global header search can navigate here
  // while this page is already open).
  const searchParams = useSearchParams();
  useEffect(() => {
    const q = searchParams.get('search');
    if (q) setSearchQuery(q);
    const tab = searchParams.get('tab');
    if (tab === 'products' || tab === 'customers') setActiveTab(tab);
  }, [searchParams]);

  // Debounce typing into the server search; new search starts at page 1.
  useEffect(() => {
    const t = setTimeout(() => {
      setOrdersSearch(searchQuery.trim());
      setOrdersPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const filteredOrders = useMemo(() => {
    // Hide TEST orders from the list (search results are already
    // filtered + TEST-hidden server-side). Summary comes from upstream
    // and may include them.
    return orders.filter((order) => {
      const name = `${order.customer.first_name} ${order.customer.last_name}`.toLowerCase();
      return !name.includes('test') && !order.items.some((i) => i.name.toLowerCase().includes('test order'));
    });
  }, [orders]);

  useEffect(() => {
    fetchOrders(ordersPage, ordersStatus, ordersSearch);
  }, [fetchOrders, ordersPage, ordersStatus, ordersSearch]);

  useEffect(() => {
    fetchProducts(productsPage);
  }, [fetchProducts, productsPage]);

  useEffect(() => {
    fetchCustomers(customersPage);
  }, [fetchCustomers, customersPage]);

  const refreshAll = useCallback(() => {
    clearApiFetchCache();
    fetchSummary();
    fetchOrders(ordersPage, ordersStatus, ordersSearch);
    fetchProducts(productsPage);
    fetchCustomers(customersPage);
  }, [fetchSummary, fetchOrders, fetchProducts, fetchCustomers, ordersPage, ordersStatus, ordersSearch, productsPage, customersPage]);

  const statusCounts = summary?.status_counts || {};

  return (
    <div className="p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-primary" />
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">Rehanza Store</h1>
            <Badge
              variant="outline"
              className="h-6 px-2.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 font-bold text-[10px] uppercase tracking-wider text-emerald-700"
            >
              Live API
            </Badge>
          </div>
          {orders.length > 0 && (
            <p className="text-sm text-muted-foreground mt-1">
              Latest order on this page: {formatDate(orders.reduce((a, o) => (o.date_created > a ? o.date_created : a), orders[0].date_created))}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={refreshAll} className="text-xs">
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Refresh
          </Button>
          <Link
            href="https://rehanza.in"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center h-9 px-4 rounded-full border border-border bg-card text-xs font-semibold text-foreground hover:bg-muted transition-all"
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
        <div className="crm-kpi-grid grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
          <Card className="finexy-card-black shadow-sm">
            <CardContent className="p-3 sm:p-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] finexy-sub">Orders today</p>
              {summaryLoading ? (
                <Skeleton className="h-8 w-20 mt-2 bg-white/20" />
              ) : (
                <p className="text-2xl font-bold tracking-tight text-white mt-1">{summary?.orders_today ?? 0}</p>
              )}
              <p className="text-xs finexy-sub mt-1">{summary?.date || '—'}</p>
            </CardContent>
          </Card>
          <Card className="finexy-card-orange shadow-sm">
            <CardContent className="p-3 sm:p-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] finexy-sub">Sales today</p>
              {summaryLoading ? (
                <Skeleton className="h-8 w-24 mt-2 bg-white/20" />
              ) : (
                <p className="text-2xl font-bold tracking-tight text-white mt-1">{formatINR(summary?.sales_today ?? 0)}</p>
              )}
              <p className="text-xs finexy-sub mt-1">₹</p>
            </CardContent>
          </Card>
          <Card className="col-span-2">
            <CardContent className="p-3 sm:p-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Orders by status (today)</p>
              {summaryLoading ? (
                <Skeleton className="h-8 w-40 mt-2 bg-muted/50" />
              ) : Object.keys(statusCounts).length === 0 ? (
                <p className="text-sm text-muted-foreground mt-2">No orders today yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2 mt-2">
                  {Object.entries(statusCounts).map(([status, count]) => (
                    <span key={status} className="inline-flex items-center gap-1.5">
                      <StatusBadge status={status} />
                      <span className="text-sm font-bold text-foreground">{count}</span>
                    </span>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <p className="text-xs text-muted-foreground -mt-2">
        Summary is live from rehanza.in and may include TEST, Cancelled and Refunded orders. TEST orders are hidden in the list below. Search Console impressions/clicks and profit, returns &amp; RTO are not provided by the REHANZA API yet — those fields are unavailable, not estimated.
      </p>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)} className="space-y-4">
        <FilterSelect label="Store section" value={activeTab} onChange={setActiveTab} className="sm:max-w-xs"
          options={[{value:'orders',label:'Orders'},{value:'products',label:'Products'},{value:'customers',label:'Customers'}]} />

        {/* Orders */}
        <TabsContent value="orders" role="region" aria-labelledby={undefined} aria-label="Orders" className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="website-order-status" className="text-xs font-bold text-muted-foreground">
              Status
            </label>
            <select
              id="website-order-status"
              value={ordersStatus}
              onChange={(e) => {
                setOrdersStatus(e.target.value);
                setOrdersPage(1);
              }}
              className="border border-input bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 h-10 rounded-full px-4 text-xs font-semibold"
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
                placeholder="Search all orders by Order ID, customer, or product..."
                className="border border-input bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 w-full h-10 rounded-full pl-9 pr-8 text-xs font-medium"
              />
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-primary text-sm leading-none"
                >
                  ×
                </button>
              )}
            </div>
            {ordersSearch && !ordersLoading && !ordersError && ordersPagination && (
              <span className="text-xs font-bold text-muted-foreground">
                {ordersPagination.total} matching order{ordersPagination.total === 1 ? '' : 's'} across all store orders
              </span>
            )}
          </div>

          {ordersError ? (
            <ErrorPanel message={ordersError} onRetry={() => fetchOrders(ordersPage, ordersStatus, ordersSearch)} />
          ) : ordersLoading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12 w-full rounded-[1.5rem] bg-muted/50" />
              ))}
            </div>
          ) : filteredOrders.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-center text-sm font-medium text-muted-foreground">
                {searchQuery.trim() ? 'No orders match your search.' : 'No orders found.'}
              </CardContent>
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider">Order</TableHead>
                    <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider">Date</TableHead>
                    <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider">Customer</TableHead>
                    <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider">Status</TableHead>
                    <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredOrders.map((order) => (
                    <TableRow
                      key={order.id}
                      className="border-border hover:bg-muted/50 cursor-pointer"
                      onClick={() => fetchOrderDetail(order.id)}
                    >
                      <TableCell className="font-black text-foreground">#{order.number}</TableCell>
                      <TableCell className="text-foreground">{formatShortDate(order.date_created)}</TableCell>
                      <TableCell className="text-foreground">
                        {fullName(order.customer.first_name, order.customer.last_name)}
                        <span className="block text-xs text-muted-foreground">{order.customer.email || '—'}</span>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={order.status} />
                      </TableCell>
                      <TableCell className="text-right font-black text-foreground">{formatINR(order.total)}</TableCell>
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
        <TabsContent value="products" role="region" aria-labelledby={undefined} aria-label="Products" className="space-y-3">
          {productsError ? (
            <ErrorPanel message={productsError} onRetry={() => fetchProducts(productsPage)} />
          ) : productsLoading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12 w-full rounded-[1.5rem] bg-muted/50" />
              ))}
            </div>
          ) : products.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-center text-sm font-medium text-muted-foreground">
                No products found.
              </CardContent>
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider">Product</TableHead>
                    <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider">SKU</TableHead>
                    <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider">Type</TableHead>
                    <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider text-right">Price</TableHead>
                    <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider text-right">Stock</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {products.map((product) => (
                    <TableRow key={product.id} className="border-border hover:bg-muted/50">
                      <TableCell className="text-foreground">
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
                            <span className="h-10 w-10 rounded-lg bg-muted/50 flex items-center justify-center shrink-0">
                              <Package className="h-4 w-4 text-muted-foreground" />
                            </span>
                          )}
                          <span>
                            <span className="block font-bold text-foreground">{product.name}</span>
                            <Link
                              href={product.permalink}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-primary hover:underline"
                            >
                              View on rehanza.in
                            </Link>
                          </span>
                        </span>
                      </TableCell>
                      <TableCell className="text-foreground">{product.sku || '—'}</TableCell>
                      <TableCell className="text-foreground">{TYPE_LABELS[product.type] || product.type}</TableCell>
                      <TableCell className="text-right font-black text-foreground">
                        {formatINR(product.price)}
                        {product.sale_price > 0 && product.regular_price > product.sale_price && (
                          <span className="block text-xs font-bold text-muted-foreground line-through">
                            {formatINR(product.regular_price)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-foreground">
                        {STOCK_LABELS[product.stock_status] || product.stock_status}
                        {product.stock_quantity != null && (
                          <span className="block text-xs text-muted-foreground">Qty {product.stock_quantity}</span>
                        )}
                        <span className="block text-xs capitalize text-muted-foreground">{product.status}</span>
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
        <TabsContent value="customers" role="region" aria-labelledby={undefined} aria-label="Customers" className="space-y-3">
          <Input value={customerSearch} onChange={(e)=>setCustomerSearch(e.target.value)} placeholder="Search customers on this page..." className="max-w-sm rounded-full" />
          {customersError ? (
            <ErrorPanel message={customersError} onRetry={() => fetchCustomers(customersPage)} />
          ) : customersLoading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12 w-full rounded-[1.5rem] bg-muted/50" />
              ))}
            </div>
          ) : customers.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-center text-sm font-medium text-muted-foreground">
                No customers found.
              </CardContent>
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider">Customer</TableHead>
                    <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider">Email</TableHead>
                    <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider">Phone</TableHead>
                    <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider">City</TableHead>
                    <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider">Registered</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {customers.filter(c=>{const q=customerSearch.trim().toLowerCase();return !q||`${c.first_name} ${c.last_name} ${c.email} ${c.phone||''} ${c.city||''}`.toLowerCase().includes(q);}).map((customer) => (
                    <TableRow key={customer.id} className="border-border hover:bg-muted/50">
                      <TableCell className="font-bold text-foreground">
                        {fullName(customer.first_name, customer.last_name)}
                      </TableCell>
                      <TableCell className="text-foreground">{customer.email}</TableCell>
                      <TableCell className="text-foreground">{customer.phone || '—'}</TableCell>
                      <TableCell className="text-foreground">
                        {customer.city || '—'}
                        {customer.state ? `, ${customer.state}` : ''}
                      </TableCell>
                      <TableCell className="text-foreground">{formatShortDate(customer.registered)}</TableCell>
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
        <DialogContent className="bg-card border border-border text-foreground max-w-2xl max-h-[85vh] overflow-y-auto rounded-[1.5rem] shadow-sm backdrop-blur-none">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold tracking-tight">
              Order {detailOrder ? `#${detailOrder.number}` : detailOrderId ? `#${detailOrderId}` : ''}
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Live order from rehanza.in — read-only.
            </DialogDescription>
          </DialogHeader>
          {detailLoading ? (
            <div className="space-y-2 py-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-10 w-full rounded-[1.5rem] bg-muted/50" />
              ))}
            </div>
          ) : detailError ? (
            <ErrorPanel message={detailError} onRetry={() => detailOrderId !== null && fetchOrderDetail(detailOrderId)} />
          ) : detailOrder ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge status={detailOrder.status} />
                <span className="text-sm text-foreground">{formatDate(detailOrder.date_created)}</span>
                <span className="text-sm text-foreground">{detailOrder.payment_method_title}</span>
                <span className="text-lg font-black text-foreground ml-auto">{formatINR(detailOrder.total)}</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-[1.5rem] border border-border bg-muted/50 p-4">
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Billing contact</p>
                  <p className="font-bold text-foreground mt-1">
                    {fullName(detailOrder.customer.first_name, detailOrder.customer.last_name)}
                  </p>
                  <p className="text-sm text-foreground">{detailOrder.customer.email || '—'}</p>
                  <p className="text-sm text-foreground">{detailOrder.customer.phone || '—'}</p>
                  <p className="text-xs text-muted-foreground mt-2">
                    Billing address is not provided by the REHANZA API.
                  </p>
                </div>
                <div className="rounded-[1.5rem] border border-border bg-muted/50 p-4">
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Shipping address</p>
                  <p className="font-bold text-foreground mt-1">
                    {fullName(detailOrder.shipping.first_name, detailOrder.shipping.last_name)}
                  </p>
                  <p className="text-sm text-foreground">{shippingAddress(detailOrder)}</p>
                </div>
              </div>

              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">Items</p>
                <Table>
                  <TableHeader>
                    <TableRow className="border-border hover:bg-transparent">
                      <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider">Item</TableHead>
                      <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider">SKU</TableHead>
                      <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider text-right">Qty</TableHead>
                      <TableHead className="text-muted-foreground font-black text-[10px] uppercase tracking-wider text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detailOrder.items.map((item) => (
                      <TableRow key={item.item_id} className="border-border hover:bg-transparent">
                        <TableCell className="text-foreground">{item.name}</TableCell>
                        <TableCell className="text-foreground">{item.sku || '—'}</TableCell>
                        <TableCell className="text-right text-foreground">{item.quantity}</TableCell>
                        <TableCell className="text-right font-bold text-foreground">{formatINR(item.total)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="rounded-[1.5rem] border border-border bg-muted/50 p-4 space-y-1 text-sm">
                <p className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span className="font-bold text-foreground">{formatINR(detailOrder.subtotal)}</span></p>
                <p className="flex justify-between"><span className="text-muted-foreground">Shipping</span><span className="font-bold text-foreground">{formatINR(detailOrder.shipping_total)}</span></p>
                <p className="flex justify-between"><span className="text-muted-foreground">Tax</span><span className="font-bold text-foreground">{formatINR(detailOrder.tax_total)}</span></p>
                <p className="flex justify-between"><span className="text-muted-foreground">Discount</span><span className="font-bold text-foreground">{formatINR(detailOrder.discount_total)}</span></p>
                <p className="flex justify-between border-t border-border pt-2"><span className="text-muted-foreground">Total</span><span className="font-black text-foreground">{formatINR(detailOrder.total)}</span></p>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
