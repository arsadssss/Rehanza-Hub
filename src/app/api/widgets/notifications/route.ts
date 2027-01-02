import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { authorizeWidgetRequest } from '@/lib/widgets/auth';
import { ensureMarketplaceOrdersTable } from '@/lib/marketplace/orders-service';
import { ensureAlerts } from '@/lib/order-alerts/server';
import { getStoreOrdersAcrossPages } from '@/lib/rehanza/client';

export const dynamic = 'force-dynamic';

type WidgetNotification = {
  id: string;
  type: string;
  platform: string | null;
  title: string;
  description: string;
  orderId: string | null;
  amount: number | null;
  createdAt: string;
  severity: 'green' | 'gold' | 'red' | 'blue';
};

/**
 * GET /api/widgets/notifications — read-only feed for the iPhone
 * Scriptable "Notification Centre" widget.
 *
 * Built only from real CRM events: order_alerts history (new orders and
 * payouts, the same events that drive push notifications), cancelled /
 * RTO marketplace orders, pending-dispatch count and low-stock listings.
 * There is no read/unread state in the CRM, so unreadCount is null and
 * the widget shows no badge. No customer PII is ever included.
 */
export async function GET(request: Request) {
  const auth = authorizeWidgetRequest(request);
  if (!auth.ok) return auth.response;

  const serverTime = new Date().toISOString();
  const notifications: WidgetNotification[] = [];

  // (a) Persistent alert history: new orders + payouts.
  try {
    await ensureAlerts();
    const alerts = await sql`
      SELECT id, details, created_at FROM order_alerts
      ORDER BY created_at DESC, id DESC
      LIMIT 20`;
    for (const row of alerts) {
      const details = (row.details || {}) as Record<string, unknown>;
      const createdAt = new Date(row.created_at).toISOString();
      if (details.kind === 'payout') {
        notifications.push({
          id: `alert-${row.id}`,
          type: 'payout',
          platform: details.platform ? String(details.platform) : null,
          title: 'New payout added',
          description: details.date ? String(details.date) : '',
          orderId: null,
          amount:
            details.amount != null ? Number(details.amount) : null,
          createdAt,
          severity: 'blue',
        });
      } else {
        const platform = details.platform
          ? String(details.platform)
          : 'Marketplace';
        const product = details.product ? String(details.product) : '';
        const qty = Number(details.qty || 1);
        notifications.push({
          id: `alert-${row.id}`,
          type: 'new_order',
          platform,
          title: `New ${platform} order`,
          description: product ? `${product} × ${qty}` : '',
          orderId: null,
          amount:
            details.amount != null ? Number(details.amount) : null,
          createdAt,
          severity: 'green',
        });
      }
    }
  } catch (error) {
    console.error('Widget notifications: alerts query failed', error);
  }

  // (b) Cancelled / RTO marketplace orders, (c) pending dispatch.
  try {
    await ensureMarketplaceOrdersTable();
    const problemOrders = await sql`
      SELECT id, platform, account, order_id, product, amount, status,
             created_at, updated_at
      FROM marketplace_orders
      WHERE status IN ('Cancelled', 'RTO', 'Return')
        AND COALESCE(updated_at, created_at) >= NOW() - INTERVAL '7 days'
      ORDER BY updated_at DESC, id DESC
      LIMIT 5`;
    for (const row of problemOrders) {
      const isRto = row.status === 'RTO';
      const isReturn = row.status === 'Return';
      notifications.push({
        id: `order-${row.id}-${String(row.status).toLowerCase()}`,
        type: isRto ? 'rto' : isReturn ? 'return' : 'cancellation',
        platform: String(row.platform),
        title: isRto
          ? `${row.platform} order RTO`
          : isReturn
            ? `${row.platform} order return`
            : `${row.platform} order cancelled`,
        description: [row.account, row.product].filter(Boolean).join(' · '),
        orderId: row.order_id ? String(row.order_id) : null,
        amount: row.amount != null ? Number(row.amount) : null,
        createdAt: new Date(row.updated_at || row.created_at).toISOString(),
        severity: 'red',
      });
    }

    // Pending = every not-yet-picked order, whatever its date (Sir's
    // rule). Only Pending / Ready to Ship count; Upcoming (not yet in
    // the dispatch window), picked/Shipped, Delivered, Cancelled, RTO
    // and Return never do.
    const [pending] = await sql`
      SELECT COUNT(*)::int AS count FROM marketplace_orders
      WHERE status IN ('Pending', 'Ready to Ship')`;
    let pendingCount = Number(pending?.count || 0);
    // Website pending too (all dates), so this matches the orders widget.
    try {
      const pendingStoreOrders = await Promise.all([
        getStoreOrdersAcrossPages({ status: 'pending' }),
        getStoreOrdersAcrossPages({ status: 'processing' }),
        getStoreOrdersAcrossPages({ status: 'on-hold' }),
      ]);
      pendingCount += pendingStoreOrders.reduce(
        (sum, rows) => sum + rows.length,
        0,
      );
    } catch {
      // Website integration down — marketplace pending still shows.
    }
    if (pendingCount > 0) {
      notifications.push({
        id: 'pending-dispatch',
        type: 'pending_dispatch',
        platform: null,
        title: 'Total pending',
        description: `${pendingCount} order${pendingCount === 1 ? '' : 's'} pending, not picked yet`,
        orderId: null,
        amount: null,
        createdAt: serverTime,
        severity: 'gold',
      });
    }
  } catch (error) {
    console.error('Widget notifications: orders query failed', error);
  }

  // (d) Low-stock active listings (best effort: table/columns may vary).
  try {
    const lowStock = await sql`
      SELECT sku, title, platform, stock FROM product_skus
      WHERE stock IS NOT NULL AND stock <= 2
        AND LOWER(COALESCE(listing_status, '')) = 'active'
      ORDER BY stock ASC
      LIMIT 3`;
    for (const row of lowStock) {
      notifications.push({
        id: `low-stock-${row.sku}`,
        type: 'low_stock',
        platform: row.platform ? String(row.platform) : null,
        title: 'Low stock alert',
        description: `${row.title || row.sku} · stock ${Number(row.stock)}`,
        orderId: null,
        amount: null,
        createdAt: serverTime,
        severity: 'red',
      });
    }
  } catch {
    // product_skus or its stock columns unavailable — skip silently.
  }

  notifications.sort(
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  return NextResponse.json(
    {
      success: true,
      serverTime,
      timezone: 'Asia/Kolkata',
      unreadCount: null,
      notifications: notifications.slice(0, 20),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
