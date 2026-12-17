import { sql } from '@/lib/db';

/**
 * Manual marketplace orders (Sales Channels > Marketplace Orders, owner
 * order 17 Dec 2026). rehanza.in orders sync automatically; Amazon /
 * Flipkart / Meesho / Myntra orders are added manually here every day.
 * Table is self-applying (same pattern as pricing-service). Starts empty.
 */

export const ORDER_PLATFORMS = ['Amazon', 'Flipkart', 'Meesho', 'Myntra'] as const;
export const ORDER_ACCOUNTS = ['Rehanza Shop', 'Rehanza Lifestyle'] as const;
export const ORDER_STATUSES = [
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
  'RTO',
] as const;

export interface MarketplaceOrder {
  id: number;
  platform: string;
  account: string;
  orderId: string;
  product: string;
  qty: number;
  amount: number;
  status: string;
  orderDate: string;
}

export interface MarketplaceOrderInput {
  platform?: string;
  account?: string;
  orderId?: string;
  product?: string;
  qty?: number;
  amount?: number;
  status?: string;
  orderDate?: string;
}

export class DuplicateOrderError extends Error {
  status = 409;
}

let ensurePromise: Promise<boolean> | null = null;

export function ensureMarketplaceOrdersTable(): Promise<boolean> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      try {
        await sql`
          CREATE TABLE IF NOT EXISTS marketplace_orders (
            id BIGSERIAL PRIMARY KEY,
            platform TEXT NOT NULL,
            account TEXT NOT NULL,
            order_id TEXT NOT NULL,
            product TEXT NOT NULL DEFAULT '',
            qty INT NOT NULL DEFAULT 1,
            amount NUMERIC NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'Processing',
            order_date DATE NOT NULL DEFAULT CURRENT_DATE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )`;
        await sql`
          CREATE UNIQUE INDEX IF NOT EXISTS marketplace_orders_platform_order_key
          ON marketplace_orders (platform, LOWER(order_id))`;
        return true;
      } catch (error) {
        console.error('ensureMarketplaceOrdersTable failed:', error);
        ensurePromise = null;
        return false;
      }
    })();
  }
  return ensurePromise;
}

function toOrder(r: any): MarketplaceOrder {
  const d = r.order_date;
  const orderDate =
    d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);
  return {
    id: Number(r.id),
    platform: r.platform,
    account: r.account,
    orderId: r.order_id,
    product: r.product || '',
    qty: Number(r.qty || 1),
    amount: Number(r.amount || 0),
    status: r.status,
    orderDate,
  };
}

/** Today's date in IST (Asia/Kolkata), YYYY-MM-DD. */
export function todayIST(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export interface OrderFilters {
  platform?: string;
  account?: string;
  from?: string;
  to?: string;
}

export async function getMarketplaceOrders(filters: OrderFilters) {
  await ensureMarketplaceOrdersTable();
  const platform =
    filters.platform && ORDER_PLATFORMS.includes(filters.platform as any)
      ? filters.platform
      : null;
  const account =
    filters.account && ORDER_ACCOUNTS.includes(filters.account as any)
      ? filters.account
      : null;
  const from = filters.from || null;
  const to = filters.to || null;
  const rows = await sql`
    SELECT * FROM marketplace_orders
    WHERE (${platform}::text IS NULL OR platform = ${platform})
      AND (${account}::text IS NULL OR account = ${account})
      AND (${from}::date IS NULL OR order_date >= ${from}::date)
      AND (${to}::date IS NULL OR order_date <= ${to}::date)
    ORDER BY order_date DESC, id DESC`;
  const today = todayIST();
  const summaryRows = await sql`
    SELECT platform, COUNT(*)::int AS count,
           COALESCE(SUM(amount), 0)::numeric AS amount
    FROM marketplace_orders
    WHERE order_date = ${today}::date
    GROUP BY platform`;
  const byPlatform: Record<string, { count: number; amount: number }> = {};
  let todayCount = 0;
  let todayAmount = 0;
  for (const p of ORDER_PLATFORMS) byPlatform[p] = { count: 0, amount: 0 };
  for (const r of summaryRows) {
    byPlatform[r.platform] = { count: Number(r.count), amount: Number(r.amount) };
    todayCount += Number(r.count);
    todayAmount += Number(r.amount);
  }
  return {
    orders: rows.map(toOrder),
    summary: { date: today, todayCount, todayAmount, byPlatform },
  };
}

function validate(input: MarketplaceOrderInput, partial: boolean) {
  if (!partial || input.platform !== undefined) {
    if (!ORDER_PLATFORMS.includes(String(input.platform || '') as any)) {
      throw new Error('Choose a valid platform (Amazon/Flipkart/Meesho/Myntra)');
    }
  }
  if (!partial || input.account !== undefined) {
    if (!ORDER_ACCOUNTS.includes(String(input.account || '') as any)) {
      throw new Error('Choose a valid account (Rehanza Shop/Rehanza Lifestyle)');
    }
  }
  if (!partial || input.status !== undefined) {
    if (
      input.status !== undefined &&
      !ORDER_STATUSES.includes(String(input.status) as any)
    ) {
      throw new Error('Choose a valid status');
    }
  }
  if (!partial) {
    if (!String(input.orderId || '').trim()) throw new Error('Order ID is required');
    if (!String(input.product || '').trim()) throw new Error('Product / SKU is required');
  }
  if (input.qty !== undefined && (!Number.isFinite(Number(input.qty)) || Number(input.qty) < 1)) {
    throw new Error('Quantity must be at least 1');
  }
  if (input.amount !== undefined && (!Number.isFinite(Number(input.amount)) || Number(input.amount) < 0)) {
    throw new Error('Amount must be 0 or more');
  }
  if (input.orderDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(input.orderDate))) {
    throw new Error('Order date is invalid');
  }
}

async function assertNotDuplicate(platform: string, orderId: string, excludeId?: number) {
  const rows = await sql`
    SELECT id FROM marketplace_orders
    WHERE platform = ${platform} AND LOWER(order_id) = LOWER(${orderId})
      AND (${excludeId ?? null}::bigint IS NULL OR id <> ${excludeId ?? null})
    LIMIT 1`;
  if (rows[0]) {
    throw new DuplicateOrderError(
      `Order ${orderId} is already added for ${platform}. Duplicate orders are not allowed.`,
    );
  }
}

export async function createMarketplaceOrder(
  input: MarketplaceOrderInput,
): Promise<MarketplaceOrder> {
  await ensureMarketplaceOrdersTable();
  validate(input, false);
  const platform = String(input.platform).trim();
  const orderId = String(input.orderId).trim();
  await assertNotDuplicate(platform, orderId);
  try {
    const rows = await sql`
      INSERT INTO marketplace_orders
        (platform, account, order_id, product, qty, amount, status, order_date)
      VALUES
        (${platform}, ${String(input.account).trim()}, ${orderId},
         ${String(input.product).trim()}, ${Math.round(Number(input.qty || 1))},
         ${Number(input.amount || 0)}, ${String(input.status || 'Processing')},
         ${input.orderDate || todayIST()}::date)
      RETURNING *`;
    return toOrder(rows[0]);
  } catch (error: any) {
    if (String(error?.message || '').includes('marketplace_orders_platform_order_key')) {
      throw new DuplicateOrderError(
        `Order ${orderId} is already added for ${platform}. Duplicate orders are not allowed.`,
      );
    }
    throw error;
  }
}

export async function updateMarketplaceOrder(
  id: number,
  input: MarketplaceOrderInput,
): Promise<MarketplaceOrder> {
  await ensureMarketplaceOrdersTable();
  validate(input, true);
  const current = await sql`SELECT * FROM marketplace_orders WHERE id = ${id}`;
  if (!current[0]) throw new Error('Order not found');
  const c = toOrder(current[0]);
  const platform = input.platform !== undefined ? String(input.platform).trim() : c.platform;
  const orderId = input.orderId !== undefined ? String(input.orderId).trim() : c.orderId;
  if (!orderId) throw new Error('Order ID is required');
  await assertNotDuplicate(platform, orderId, id);
  const rows = await sql`
    UPDATE marketplace_orders SET
      platform = ${platform},
      account = ${input.account !== undefined ? String(input.account).trim() : c.account},
      order_id = ${orderId},
      product = ${input.product !== undefined ? String(input.product).trim() : c.product},
      qty = ${input.qty !== undefined ? Math.round(Number(input.qty)) : c.qty},
      amount = ${input.amount !== undefined ? Number(input.amount) : c.amount},
      status = ${input.status !== undefined ? String(input.status) : c.status},
      order_date = ${(input.orderDate || c.orderDate)}::date,
      updated_at = NOW()
    WHERE id = ${id}
    RETURNING *`;
  return toOrder(rows[0]);
}

export async function deleteMarketplaceOrder(id: number): Promise<void> {
  await ensureMarketplaceOrdersTable();
  await sql`DELETE FROM marketplace_orders WHERE id = ${id}`;
}
