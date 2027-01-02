import { sql } from '@/lib/db';
import { ensureMarketplaceOrdersTable, todayIST } from './orders-service';
import { getStoreOrdersAcrossPages } from '@/lib/rehanza/client';

/**
 * Operational Returns & RTO analytics (owner order 2 Jan 2027) — live
 * Sales Channels orders only: marketplace_orders (both accounts) +
 * rehanza.in store orders. This is deliberately separate from the
 * imported reconciliation return/RTO figures; never substitute one
 * for the other. If the website integration is unreachable the
 * website row is unavailable (null counts) and totals cover
 * marketplaces only — never a fake zero.
 */

export type AnalyticsRange = 'today' | '7d' | 'month' | 'all';

export function analyticsRangeDates(range: AnalyticsRange): { from?: string; to?: string } {
  const today = todayIST();
  const shift = (days: number) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  switch (range) {
    case 'today':
      return { from: today, to: today };
    case '7d':
      return { from: shift(-6), to: today };
    case 'month':
      return { from: `${today.slice(0, 8)}01`, to: today };
    default:
      return {};
  }
}

export interface OutcomeCounts {
  total: number | null;
  returned: number | null;
  rto: number | null;
  cancelled: number | null;
  delivered: number | null;
}

const empty = (): OutcomeCounts => ({ total: 0, returned: 0, rto: 0, cancelled: 0, delivered: 0 });

export async function getOperationalOrdersAnalytics(range: AnalyticsRange) {
  const { from, to } = analyticsRangeDates(range);
  const platforms: Record<string, OutcomeCounts> = {
    Amazon: empty(),
    Flipkart: empty(),
    Meesho: empty(),
    Myntra: empty(),
    Website: { total: null, returned: null, rto: null, cancelled: null, delivered: null },
  };

  await ensureMarketplaceOrdersTable();
  const rows = await sql`
    SELECT platform, status, COUNT(*)::int AS count
    FROM marketplace_orders
    WHERE (${from ?? null}::date IS NULL OR order_date >= ${from ?? null}::date)
      AND (${to ?? null}::date IS NULL OR order_date <= ${to ?? null}::date)
    GROUP BY platform, status`;
  for (const row of rows) {
    const platform = String(row.platform);
    if (!(platform in platforms) || platform === 'Website') continue;
    const bucket = platforms[platform];
    const count = Number(row.count);
    bucket.total = (bucket.total ?? 0) + count;
    if (row.status === 'Return') bucket.returned = (bucket.returned ?? 0) + count;
    else if (row.status === 'RTO') bucket.rto = (bucket.rto ?? 0) + count;
    else if (row.status === 'Cancelled') bucket.cancelled = (bucket.cancelled ?? 0) + count;
    else if (row.status === 'Delivered') bucket.delivered = (bucket.delivered ?? 0) + count;
  }

  let websiteAvailable = true;
  try {
    const storeOrders = await getStoreOrdersAcrossPages({ from, to });
    // Website has no RTO status — rto stays null (shown as —), never 0.
    const website: OutcomeCounts = { total: storeOrders.length, returned: 0, rto: null, cancelled: 0, delivered: 0 };
    for (const order of storeOrders) {
      if (order.status === 'refunded') website.returned = (website.returned ?? 0) + 1;
      else if (order.status === 'cancelled') website.cancelled = (website.cancelled ?? 0) + 1;
      else if (order.status === 'completed') website.delivered = (website.delivered ?? 0) + 1;
    }
    platforms.Website = website;
  } catch (error) {
    websiteAvailable = false;
    console.error('Orders analytics: website orders failed', error);
  }

  const totals = empty();
  for (const bucket of Object.values(platforms)) {
    if (bucket.total === null) continue;
    totals.total = (totals.total ?? 0) + bucket.total;
    totals.returned = (totals.returned ?? 0) + (bucket.returned ?? 0);
    totals.rto = (totals.rto ?? 0) + (bucket.rto ?? 0);
    totals.cancelled = (totals.cancelled ?? 0) + (bucket.cancelled ?? 0);
    totals.delivered = (totals.delivered ?? 0) + (bucket.delivered ?? 0);
  }

  return {
    success: true,
    range,
    from: from ?? null,
    to: to ?? null,
    timezone: 'Asia/Kolkata',
    serverTime: new Date().toISOString(),
    websiteAvailable,
    partial: !websiteAvailable,
    totals,
    platforms,
    scope:
      'Operational Sales Channels orders, both accounts · Website completed = Delivered, refunded = Return, no website RTO status · Separate from imported reconciliation return/RTO',
  };
}
