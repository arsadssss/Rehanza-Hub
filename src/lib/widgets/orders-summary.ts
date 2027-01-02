import { sql } from '@/lib/db';
import {
  ensureMarketplaceOrdersTable,
  todayIST,
} from '@/lib/marketplace/orders-service';
import {
  getDashboardSummary,
  getStoreOrdersAcrossPages,
} from '@/lib/rehanza/client';

/**
 * Shared orders summary behind the iPhone/Mac widgets AND the small
 * cards at the top of the Sales Channels page, so both always show the
 * same numbers.
 *
 * totalPending and the platform cards show ALL pending orders whatever
 * their date — marketplace status Pending / Ready to Ship, website
 * status pending / processing / on-hold. Picked/Shipped/Delivered/
 * Cancelled/RTO/Return never count as pending, so an order leaves the
 * pending count as soon as pickup is recorded in the CRM, and card
 * counts always add up to totalPending. Upcoming orders (owner order
 * 2 Jan 2027) never count in totalPending, dispatchToday or the
 * platform cards on any platform until they actually arrive in the
 * dispatch window — they are reported separately as totalUpcoming
 * (and per-platform `upcoming`).
 *
 * dispatchToday is the subset that must go out today by each
 * platform's daily cutoff (IST): Flipkart 2 PM, Meesho 11 AM, Amazon
 * 4 PM, Myntra 4 PM. Orders that arrived after yesterday's cutoff and
 * up to today's cutoff dispatch today; orders after today's cutoff
 * dispatch tomorrow. Older still-pending orders (e.g. a Meesho label
 * that could not be downloaded) stay in dispatchToday until picked or
 * cancelled. marketplace_orders stores only an order DATE, no order
 * time, so the cutoff window is measured on created_at — the time the
 * order was entered into the CRM. Website orders have no cutoff rule,
 * so all website pending counts in dispatchToday.
 *
 * pendingSales is the amount sum of exactly the totalPending orders
 * (Pending / Ready to Ship, upcoming/picked excluded; website
 * pending/processing/on-hold totals) — owner order 2 Jan 2027, the
 * old "Today's Sales" card beside Total Pending read as the value of
 * the pending orders but only summed today's orders.
 * pendingSalesMissingAmount counts pending orders with a blank/₹0
 * amount (they add ₹0) so callers can note the gap.
 * totalOrders/totalSales stay today's (IST) all-orders count and
 * selling-price sum for older widget scripts. Marketplace counts come from the CRM
 * marketplace_orders table (both accounts combined); website counts
 * come from the live rehanza.in integration. If the website
 * integration is unreachable, website orders/sales are null (callers
 * show a dash) and totals cover marketplaces only — never a
 * misleading zero.
 *
 * Throws when the marketplace query fails; callers turn that into a
 * 502 / unavailable state.
 */
export async function getOrdersSummary() {
  const date = todayIST();
  const platforms: Record<
    string,
    {
      orders: number | null;
      pending: number | null;
      upcoming: number | null;
      todayOrders: number | null;
      sales: number | null;
      available?: boolean;
    }
  > = {
    amazon: { orders: 0, pending: 0, upcoming: 0, todayOrders: 0, sales: 0 },
    flipkart: { orders: 0, pending: 0, upcoming: 0, todayOrders: 0, sales: 0 },
    meesho: { orders: 0, pending: 0, upcoming: 0, todayOrders: 0, sales: 0 },
    myntra: { orders: 0, pending: 0, upcoming: 0, todayOrders: 0, sales: 0 },
    website: {
      orders: null,
      pending: null,
      upcoming: null,
      todayOrders: null,
      sales: null,
      available: false,
    },
  };

  let totalOrders = 0;
  let totalSales = 0;
  let totalPending = 0;
  let dispatchToday = 0;
  let totalUpcoming = 0;
  let pendingSales = 0;
  let pendingSalesMissingAmount = 0;

  // Independent website and marketplace sources can overlap. Resolve an
  // external failure immediately so no unhandled promise is left if SQL fails.
  const websiteData = Promise.all([
    getDashboardSummary(),
    getStoreOrdersAcrossPages({ status: 'pending' }),
    getStoreOrdersAcrossPages({ status: 'processing' }),
    getStoreOrdersAcrossPages({ status: 'on-hold' }),
  ]).then(value => ({ value, error: null as unknown }), error => ({ value: null, error }));

  await ensureMarketplaceOrdersTable();
  const [todayRows, pendingRows] = await Promise.all([
    sql`
    SELECT platform, COUNT(*)::int AS count,
           COALESCE(SUM(amount), 0)::numeric AS amount
    FROM marketplace_orders
    WHERE order_date = ${date}::date
      AND status NOT IN ('Cancelled', 'RTO', 'Return')
    GROUP BY platform`,
    sql`
    SELECT platform,
           COUNT(*) FILTER (WHERE status IN ('Pending', 'Ready to Ship'))::int AS pending,
           COUNT(*) FILTER (WHERE status = 'Upcoming')::int AS upcoming,
           COALESCE(SUM(amount) FILTER (WHERE status IN ('Pending', 'Ready to Ship')), 0)::numeric AS pending_sales,
           COUNT(*) FILTER (WHERE status IN ('Pending', 'Ready to Ship') AND COALESCE(amount, 0) = 0)::int AS pending_missing_amount,
           COUNT(*) FILTER (
             WHERE status IN ('Pending', 'Ready to Ship')
               AND created_at <= ((${date}::date + CASE LOWER(platform)
               WHEN 'flipkart' THEN TIME '14:00'
               WHEN 'meesho' THEN TIME '11:00'
               WHEN 'amazon' THEN TIME '16:00'
               WHEN 'myntra' THEN TIME '16:00'
               ELSE TIME '23:59' END) AT TIME ZONE 'Asia/Kolkata')
           )::int AS dispatch_today
    FROM marketplace_orders
    WHERE status IN ('Pending', 'Ready to Ship', 'Upcoming')
    GROUP BY platform`,
  ]);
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
  for (const row of pendingRows) {
    const key = String(row.platform).toLowerCase();
    if (key in platforms && key !== 'website') {
      // Card number = all pending for that platform.
      platforms[key].orders = Number(row.pending);
      platforms[key].pending = Number(row.pending);
      platforms[key].upcoming = Number(row.upcoming || 0);
      totalPending += Number(row.pending);
      totalUpcoming += Number(row.upcoming || 0);
      dispatchToday += Number(row.dispatch_today || 0);
      pendingSales += Number(row.pending_sales || 0);
      pendingSalesMissingAmount += Number(row.pending_missing_amount || 0);
    }
  }

  try {
    const website = await websiteData;
    if (!website.value) throw website.error;
    const [summary, ...pendingStoreOrders] = website.value;
    const websiteOrders = Number(summary.orders_today || 0);
    const websiteSales = Number(summary.sales_today || 0);
    const websitePending = pendingStoreOrders.reduce(
      (sum, rows) => sum + rows.length,
      0,
    );
    platforms.website = {
      orders: websitePending,
      pending: websitePending,
      upcoming: 0,
      todayOrders: websiteOrders,
      sales: websiteSales,
      available: true,
    };
    totalOrders += websiteOrders;
    totalSales += websiteSales;
    totalPending += websitePending;
    dispatchToday += websitePending;
    for (const rows of pendingStoreOrders) {
      for (const order of rows) {
        const amount = Number(order.total || 0);
        pendingSales += amount;
        if (!amount) pendingSalesMissingAmount += 1;
      }
    }
  } catch (error) {
    // Website integration down: keep marketplace figures, mark website
    // unavailable so callers show a dash instead of a fake zero.
    console.error('Orders summary: website summary failed', error);
  }

  return {
    success: true,
    serverTime: new Date().toISOString(),
    timezone: 'Asia/Kolkata',
    date,
    totalOrders,
    totalSales: Math.round(totalSales * 100) / 100,
    platforms,
    totalPending,
    pendingSales: Math.round(pendingSales * 100) / 100,
    pendingSalesMissingAmount,
    totalUpcoming,
    dispatchToday,
    // Older widget scripts read pendingDispatch for the dispatch card.
    pendingDispatch: dispatchToday,
    available: true,
    scope:
      'Both accounts combined · Total pending and cards show all not-yet-picked orders, upcoming excluded and shown separately · Pending sales = amount sum of the pending orders · Dispatch today by platform cutoff (Flipkart 2 PM, Meesho 11 AM, Amazon/Myntra 4 PM IST, on CRM entry time) · Cancelled/RTO/Return excluded',
  };
}
