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
 * Platform cards and pendingDispatch show ALL pending orders whatever
 * their date — marketplace status Pending / Ready to Ship, website
 * status pending / processing / on-hold. Picked/Shipped/Delivered/
 * Cancelled/RTO/Return never count as pending, so an order leaves the
 * pending count as soon as pickup is recorded in the CRM, and card
 * counts always add up to pendingDispatch. totalOrders/totalSales stay
 * today's (IST) all-orders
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
             COALESCE(SUM(amount), 0)::numeric AS amount
      FROM marketplace_orders
      WHERE order_date = ${date}::date
        AND status NOT IN ('Cancelled', 'RTO', 'Return')
      GROUP BY platform`;
    for (const row of todayRows) {
      const key = String(row.platform).toLowerCase();
      if (key in platforms && key !== 'website') {
        platforms[key].todayOrders = Number(row.count);
        platforms[key].sales = Number(row.amount);
        totalOrders += Number(row.count);
        totalSales += Number(row.amount);
      }
    }
    // Pending = every not-yet-picked order, whatever its date (Sir's
    // rule). Only Pending / Ready to Ship count; picked/Shipped and
    // beyond never do.
    const pendingRows = await sql`
      SELECT platform, COUNT(*)::int AS pending
      FROM marketplace_orders
      WHERE status IN ('Pending', 'Ready to Ship')
      GROUP BY platform`;
    for (const row of pendingRows) {
      const key = String(row.platform).toLowerCase();
      if (key in platforms && key !== 'website') {
        // Card number = all pending for that platform.
        platforms[key].orders = Number(row.pending);
        platforms[key].pending = Number(row.pending);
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
    const [summary, ...pendingStoreOrders] = await Promise.all([
      getDashboardSummary(),
      // Website pending, all dates — counted directly per status so
      // the card matches pendingDispatch.
      getStoreOrdersAcrossPages({ status: 'pending' }),
      getStoreOrdersAcrossPages({ status: 'processing' }),
      getStoreOrdersAcrossPages({ status: 'on-hold' }),
    ]);
    const websiteOrders = Number(summary.orders_today || 0);
    const websiteSales = Number(summary.sales_today || 0);
    const websitePending = pendingStoreOrders.reduce(
      (sum, rows) => sum + rows.length,
      0,
    );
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
        'Both accounts combined · Cards and pending show all not-yet-picked orders · Cancelled/RTO/Return excluded',
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
