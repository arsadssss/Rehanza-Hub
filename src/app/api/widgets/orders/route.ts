import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { authorizeWidgetRequest } from '@/lib/widgets/auth';
import {
  ensureMarketplaceOrdersTable,
  todayIST,
} from '@/lib/marketplace/orders-service';
import { getDashboardSummary } from '@/lib/rehanza/client';

export const dynamic = 'force-dynamic';

/**
 * GET /api/widgets/orders — read-only aggregate for the iPhone
 * Scriptable "Live Orders Dashboard" widget.
 *
 * Marketplace counts come from the CRM marketplace_orders table (same
 * source as Sales Channels > Marketplace Orders); website counts come
 * from the live rehanza.in integration. If the website integration is
 * unreachable, website orders/sales are null (widget shows a dash) and
 * totals cover marketplaces only — never a misleading zero.
 */
export async function GET(request: Request) {
  const auth = authorizeWidgetRequest(request);
  if (!auth.ok) return auth.response;

  const date = todayIST();
  const platforms: Record<
    string,
    { orders: number | null; sales: number | null; available?: boolean }
  > = {
    amazon: { orders: 0, sales: 0 },
    flipkart: { orders: 0, sales: 0 },
    meesho: { orders: 0, sales: 0 },
    myntra: { orders: 0, sales: 0 },
    website: { orders: null, sales: null, available: false },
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
        platforms[key] = {
          orders: Number(row.count),
          sales: Number(row.amount),
        };
        totalOrders += Number(row.count);
        totalSales += Number(row.amount);
      }
    }

    const [pending] = await sql`
      SELECT COUNT(*)::int AS count FROM marketplace_orders
      WHERE status IN ('Pending', 'Ready to Ship', 'Processing')`;
    pendingDispatch = Number(pending?.count || 0);
  } catch (error) {
    console.error('Widget orders: marketplace query failed', error);
    return NextResponse.json(
      { success: false, error: 'Order data unavailable' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const summary = await getDashboardSummary();
    const websiteOrders = Number(summary.orders_today || 0);
    const websiteSales = Number(summary.sales_today || 0);
    platforms.website = {
      orders: websiteOrders,
      sales: websiteSales,
      available: true,
    };
    totalOrders += websiteOrders;
    totalSales += websiteSales;
    const counts = summary.status_counts || {};
    pendingDispatch +=
      Number(counts.processing || 0) + Number(counts['on-hold'] || 0);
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
      scope: 'Both accounts combined · Cancelled/RTO/Return excluded',
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
