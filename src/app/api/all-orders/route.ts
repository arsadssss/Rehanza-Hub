import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getMarketplaceOrders, todayIST } from '@/lib/marketplace/orders-service';
import { getStoreOrdersAcrossPages, storeOrderIstDate } from '@/lib/rehanza/client';
import type { RehanzaOrder } from '@/lib/rehanza/types';

export const revalidate = 0;

/**
 * GET /api/all-orders?from=yyyy-mm-dd&to=yyyy-mm-dd&page=&per_page=&account=&status=
 * account: 'Rehanza Shop' | 'Rehanza Lifestyle' | 'rehanza.in' (store).
 * status: a status label, or 'not-picked' (marketplace Pending / Ready
 * to Ship + store Pending / Processing / On Hold — the Sales pending
 * card's exact scope).
 *
 * Rehanza Store + Marketplace orders merged newest-first with real
 * server pagination. Store orders are read across every upstream page
 * (see getStoreOrdersAcrossPages) — there is no 500-order cap, so the
 * count/total cover the full selected range. If one source fails, the
 * other still returns with a warning instead of an empty page.
 */

const STORE_STATUS_LABEL: Record<string, string> = {
  processing: 'Processing',
  completed: 'Completed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  pending: 'Pending',
  'on-hold': 'On Hold',
  failed: 'Failed',
};
const EXCLUDED_FROM_TOTAL = ['Cancelled', 'RTO', 'Return', 'Refunded', 'Failed'];

interface CombinedOrder {
  key: string;
  source: 'store' | 'marketplace';
  orderId: string;
  product: string;
  qty: number;
  platform: string;
  account: string;
  amount: number;
  status: string;
  date: string;
}

function storeToCombined(o: RehanzaOrder): CombinedOrder {
  return {
    key: `store-${o.id}`,
    source: 'store',
    orderId: `#${o.number || o.id}`,
    product: o.items.map((i) => i.name).join(', ') || '—',
    qty: o.items.reduce((sum, i) => sum + i.quantity, 0),
    platform: 'Rehanza Store',
    account: 'rehanza.in',
    amount: o.total,
    status: STORE_STATUS_LABEL[o.status] || o.status,
    date: storeOrderIstDate(o),
  };
}

const dateParam = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!(session?.user as { id?: string } | undefined)?.id) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  const sp = request.nextUrl.searchParams;
  const from = dateParam(sp.get('from'));
  const to = dateParam(sp.get('to'));
  const accountParam = sp.get('account');
  const accountFilter = ['Rehanza Shop', 'Rehanza Lifestyle', 'rehanza.in'].includes(accountParam || '')
    ? accountParam
    : null;
  const platformParam = sp.get('platform');
  const platformFilter = ['Amazon', 'Flipkart', 'Meesho', 'Myntra', 'Website'].includes(platformParam || '')
    ? platformParam === 'Website' ? 'Rehanza Store' : platformParam
    : null;
  const statusParam = sp.get('status');
  const NOT_PICKED = ['Pending', 'Ready to Ship', 'Processing', 'On Hold'];
  const statusFilter = statusParam === 'not-picked'
    ? NOT_PICKED
    : statusParam === 'Delivered'
      ? ['Delivered', 'Completed']
      : statusParam === 'Return'
        ? ['Return', 'Refunded']
    : statusParam && statusParam !== 'all'
      ? [statusParam]
      : null;
  const page = Math.max(1, Number.parseInt(sp.get('page') || '1', 10) || 1);
  const perPage = Math.min(100, Math.max(1, Number.parseInt(sp.get('per_page') || '50', 10) || 50));
  const today = todayIST();
  const rangeIncludesToday = (!from || from <= today) && (!to || to >= today);

  const warnings: string[] = [];

  const marketplacePromise = getMarketplaceOrders({ from, to })
    .then(({ orders }) =>
      orders.map((o: any): CombinedOrder => ({
        key: `marketplace-${o.id}`,
        source: 'marketplace',
        orderId: o.orderId,
        product: o.product,
        qty: o.qty,
        platform: o.platform,
        account: o.account,
        amount: o.amount,
        status: o.status,
        date: o.orderDate,
      })),
    )
    .catch((error: any) => {
      console.error('All orders: marketplace load failed:', error?.message || error);
      warnings.push('Marketplace orders could not be loaded.');
      return [] as CombinedOrder[];
    });

  const storePromise = getStoreOrdersAcrossPages({ from, to })
    .then((orders) => orders.map(storeToCombined))
    .catch((error: any) => {
      console.error('All orders: store load failed:', error?.message || error);
      warnings.push('Store orders could not be loaded.');
      return [] as CombinedOrder[];
    });

  // Today headline stays real even when the selected range excludes today.
  const todayPromise = rangeIncludesToday
    ? null
    : Promise.all([
        getMarketplaceOrders({ from: today, to: today })
          .then(({ orders }) =>
            orders.map((o: any): CombinedOrder => ({
              key: `marketplace-${o.id}`,
              source: 'marketplace',
              orderId: o.orderId,
              product: o.product,
              qty: o.qty,
              platform: o.platform,
              account: o.account,
              amount: o.amount,
              status: o.status,
              date: o.orderDate,
            })),
          )
          .catch(() => [] as CombinedOrder[]),
        getStoreOrdersAcrossPages({ from: today, to: today })
          .then((orders) => orders.map(storeToCombined))
          .catch(() => [] as CombinedOrder[]),
      ]).then(([m, s]) => [...m, ...s]);

  const [marketplace, store, todayRows] = await Promise.all([
    marketplacePromise,
    storePromise,
    todayPromise,
  ]);

  const combined = [...marketplace, ...store]
    .filter((o) => !accountFilter || o.account === accountFilter)
    .filter((o) => !platformFilter || o.platform === platformFilter)
    .filter((o) => !statusFilter || statusFilter.includes(o.status))
    .sort((a, b) =>
      a.date < b.date ? 1 : a.date > b.date ? -1 : a.key < b.key ? 1 : -1,
    );
  const total = combined.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(page, totalPages);
  const todayList = todayRows ?? combined.filter((o) => o.date === today);

  return NextResponse.json({
    success: true,
    orders: combined.slice((safePage - 1) * perPage, safePage * perPage),
    pagination: { page: safePage, per_page: perPage, total, total_pages: totalPages },
    totalAmount: combined
      .filter((o) => !EXCLUDED_FROM_TOTAL.includes(o.status))
      .reduce((sum, o) => sum + o.amount, 0),
    today: {
      count: todayList.length,
      amount: todayList
        .filter((o) => !EXCLUDED_FROM_TOTAL.includes(o.status))
        .reduce((sum, o) => sum + o.amount, 0),
      store: todayList.filter((o) => o.source === 'store').length,
      marketplace: todayList.filter((o) => o.source === 'marketplace').length,
    },
    ...(warnings.length ? { warnings } : {}),
  });
}
