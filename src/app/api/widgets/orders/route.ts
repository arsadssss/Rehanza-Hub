import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { authorizeWidgetRequest } from '@/lib/widgets/auth';
import {
  ensureMarketplaceOrdersTable,
  todayIST,
} from '@/lib/marketplace/orders-service';
import {
  getDashboardSummary,
  getStoreOrdersAcrossPages,
} from '@/lib/rehanza/client';

export const dynamic = 'force-dynamic';

/**
 * GET /api/widgets/orders — read-only aggregate for the iPhone
 * Scriptable "Live Orders Dashboard" widget.
 *
 * Platform cards and pendingDispatch show ONLY today's (IST) pending
 * orders — marketplace status Pending / Ready to Ship, website status
 * pending / processing / on-hold. Picked/Shipped/Delivered/Cancelled/
 * RTO/Return never count as pending, and neither do older orders, so
 * a picked order leaves the pending count the same day its status is
 * updated in the CRM. totalOrders/totalSales stay today's all-orders
 * count and selling-price sum. Marketplace counts come from the CRM
 * marketplace_orders table (same source as Sales Channels >
 * Marketplace Orders); website counts come from the live rehanza.in
 * integration. If the website integration is
 * unreachable, website orders/sales are null (widget shows a dash) and
 * totals cover marketplaces only — never a misleading zero.
 */
export async function GET(request: Request) {
  const auth = authorizeWidgetRequest(request);
  if (!auth.ok) return auth.response;

  const date = todayIST();
  const platforms: Record<
    string,
    {
      orders: number | null;
      pending: number | null;
      todayOrders: number | null;
      sales: number | null;
      available?: boolean;
    }
  > = {
    amazon: { orders: 0, pending: 0, todayOrders: 0, sales: 0 },
    flipkart: { orders: 0, pending: 0, todayOrders: 0, sales: 0 },
    meesho: { orders: 0, pending: 0, todayOrders: 0, sales: 0 },
    myntra: { orders: 0, pending: 0, todayOrders: 0, sales: 0 },
    website: {
      orders: null,
      pending: null,
      todayOrders: null,
      sales: null,
      available: false,
    },
  };

  let totalOrders = 0;
  let totalSales = 0;
  let pendingDispatch = 0;

  try {
    await ensureMarketplaceOrdersTable();
    const todayRows = await sql`
      SELECT platform, COUNT(*)::int AS count,
             COUNT(*) FILTER (
               WHERE status IN ('Pending', 'Ready to Ship')
             )::int AS pending,
             COALESCE(SUM(amount), 0)::numeric AS amount
      FROM marketplace_orders
      WHERE order_date = ${date}::date
        AND status NOT IN ('Cancelled', 'RTO', 'Return')
      GROUP BY platform`;
    for (const row of todayRows) {
      const key = String(row.platform).toLowerCase();
      if (key in platforms && key !== 'website') {
        platforms[key] = {
          // Card number = today's pending only (Sir's rule).
          orders: Number(row.pending),
          pending: Number(row.pending),
          todayOrders: Number(row.count),
          sales: Number(row.amount),
        };
        totalOrders += Number(row.count);
        totalSales += Number(row.amount);
        pendingDispatch += Number(row.pending);
      }
    }
  } catch (error) {
    console.error('Widget orders: marketplace query failed', error);
    return NextResponse.json(
      { success: false, error: 'Order data unavailable' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const [summary, todayStoreOrders] = await Promise.all([
      getDashboardSummary(),
      getStoreOrdersAcrossPages({ from: date, to: date }),
    ]);
    const websiteOrders = Number(summary.orders_today || 0);
    const websiteSales = Number(summary.sales_today || 0);
    // Today's website pending only — summary status_counts has no
    // proven date scope, so count today's store orders directly.
    const websitePending = todayStoreOrders.filter((order) =>
      ['pending', 'processing', 'on-hold'].includes(
        String(order.status).toLowerCase(),
      ),
    ).length;
    platforms.website = {
      orders: websitePending,
      pending: websitePending,
      todayOrders: websiteOrders,
      sales: websiteSales,
      available: true,
    };
    totalOrders += websiteOrders;
    totalSales += websiteSales;
    pendingDispatch += websitePending;
  } catch (error) {
    // Website integration down: keep marketplace figures, mark website
    // unavailable so the widget shows a dash instead of a fake zero.
    console.error('Widget orders: website summary failed', error);
  }

  return NextResponse.json(
    {
      success: true,
      serverTime: new Date().toISOString(),
      timezone: 'Asia/Kolkata',
      date,
      totalOrders,
      totalSales: Math.round(totalSales * 100) / 100,
      platforms,
      pendingDispatch,
      available: true,
      scope:
        'Both accounts combined · Cards and pending show today pending only · Cancelled/RTO/Return excluded',
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
