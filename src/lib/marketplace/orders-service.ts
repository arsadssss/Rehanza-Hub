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
  'Upcoming',
  'Pending',
  'Ready to Ship',
  'Shipped',
  'Delivered',
  'Cancelled',
  'RTO',
  'Return',
] as const;

/**
 * Statuses still waiting for dispatch (widget pending count).
 *
 * UPCOMING RULE (owner order 2 Jan 2027, STANDING): an order still in
 * the platform's Upcoming queue — placed but not yet in the dispatch
 * window — is entered with status "Upcoming", NOT "Pending". Upcoming
 * orders never count in Total Pending, Dispatch Today or the platform
 * pending cards on any platform; they show only in the separate
 * Upcoming count. Daily sync: when the order actually arrives in the
 * dispatch queue (To Accept / To Pack / To Dispatch, Meesho Pending /
 * Ready to Ship), move it Upcoming → Pending / Ready to Ship. Picked
 * (Shipped) orders likewise never count as pending.
 */
export const PENDING_DISPATCH_STATUSES = ['Pending', 'Ready to Ship'] as const;

/**
 * Platform-style statuses (owner order 30 Dec 2026): the old generic
 * "Processing" is gone — those orders are "Pending", same as the
 * marketplace panels show. Legacy values still arriving from an old
 * client are mapped instead of rejected.
 */
export function normalizeOrderStatus(status?: string | null): string {
  const value = String(status || '').trim();
  if (!value || value === 'Processing') return 'Pending';
  if (value.toLowerCase() === 'upcoming') return 'Upcoming';
  return value;
}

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
            status TEXT NOT NULL DEFAULT 'Pending',
            order_date DATE NOT NULL DEFAULT CURRENT_DATE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )`;
        await sql`
          CREATE UNIQUE INDEX IF NOT EXISTS marketplace_orders_account_platform_order_key
          ON marketplace_orders (account, platform, LOWER(order_id))`;
        await sql`DROP INDEX IF EXISTS marketplace_orders_platform_order_key`;
        await sql`
          CREATE TABLE IF NOT EXISTS marketplace_order_status_history (
            id BIGSERIAL PRIMARY KEY,
            order_id BIGINT NOT NULL,
            old_status TEXT,
            new_status TEXT NOT NULL,
            changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )`;
        // One-time status rename: old "Processing" orders are "Pending"
        // (platform wording). Runs on every cold start; a no-op once done.
        await sql`
          UPDATE marketplace_orders SET status = 'Pending'
          WHERE status = 'Processing'`;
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
  // order_date is a DATE (calendar day, IST business date). Prefer the
  // exact text form from SQL: the pg DATE parser builds a local-midnight
  // Date, so toISOString() shifts it one day back on any server whose
  // timezone is ahead of UTC. Local components recover the same day.
  const text = r.order_date_text || r.order_date;
  const orderDate =
    text instanceof Date
      ? [
          text.getFullYear(),
          String(text.getMonth() + 1).padStart(2, '0'),
          String(text.getDate()).padStart(2, '0'),
        ].join('-')
      : String(text).slice(0, 10);
  return {
    id: Number(r.id),
    platform: r.platform,
    account: r.account,
    orderId: r.order_id,
    product: r.product || '',
    qty: Number(r.qty || 1),
    amount: Number(r.amount || 0),
    status: normalizeOrderStatus(r.status),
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
  status?: string;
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
  const status =
    filters.status && ORDER_STATUSES.includes(filters.status as any)
      ? filters.status
      : null;
  const dateParam = (v?: string) =>
    v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
  const from = dateParam(filters.from);
  const to = dateParam(filters.to);
  const rows = await sql`
    SELECT *, order_date::text AS order_date_text FROM marketplace_orders
    WHERE (${platform}::text IS NULL OR platform = ${platform})
      AND (${account}::text IS NULL OR account = ${account})
      AND (${status}::text IS NULL OR status = ${status}
           OR (${status} = 'Pending' AND status = 'Processing'))
      AND (${from}::date IS NULL OR order_date >= ${from}::date)
      AND (${to}::date IS NULL OR order_date <= ${to}::date)
    ORDER BY order_date DESC, id DESC`;
  const today = todayIST();
  const orders = rows.map(toOrder);
  // Summary for the selected period/filters, derived from the same rows
  // the table shows so the numbers always match. today* stays the real
  // IST-today headline regardless of the selected range.
  const byPlatform: Record<string, { count: number; amount: number }> = {};
  for (const p of ORDER_PLATFORMS) byPlatform[p] = { count: 0, amount: 0 };
  let count = 0;
  let amount = 0;
  for (const o of orders) {
    if (!byPlatform[o.platform]) byPlatform[o.platform] = { count: 0, amount: 0 };
    byPlatform[o.platform].count += 1;
    if (!['Cancelled', 'RTO', 'Return'].includes(o.status)) byPlatform[o.platform].amount += o.amount;
    count += 1;
    if (!['Cancelled', 'RTO', 'Return'].includes(o.status)) amount += o.amount;
  }
  const todayRows = await sql`
    SELECT COUNT(*)::int AS count,
           COALESCE(SUM(amount) FILTER (WHERE status NOT IN ('Cancelled', 'RTO', 'Return')), 0)::numeric AS amount
    FROM marketplace_orders
    WHERE order_date = ${today}::date`;
  return {
    orders,
    summary: {
      date: today,
      from,
      to,
      count,
      amount,
      byPlatform,
      todayCount: Number(todayRows[0]?.count || 0),
      todayAmount: Number(todayRows[0]?.amount || 0),
    },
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
      !ORDER_STATUSES.includes(normalizeOrderStatus(input.status) as any)
    ) {
      throw new Error('Choose a valid status');
    }
  }
  if (!partial) {
    if (!String(input.orderId || '').trim()) throw new Error('Order ID is required');
    if (!String(input.product || '').trim()) throw new Error('Product / SKU is required');
  }
  if (
    input.qty !== undefined &&
    (!Number.isInteger(Number(input.qty)) || Number(input.qty) < 1 || Number(input.qty) > 100000)
  ) {
    throw new Error('Quantity must be a whole number between 1 and 100000');
  }
  if (
    input.amount !== undefined &&
    (!Number.isFinite(Number(input.amount)) || Number(input.amount) < 0 || Number(input.amount) > 100000000)
  ) {
    throw new Error('Amount must be between 0 and 100000000');
  }
  if (input.orderId !== undefined && String(input.orderId).trim().length > 200) {
    throw new Error('Order ID is too long');
  }
  if (input.product !== undefined && String(input.product).trim().length > 500) {
    throw new Error('Product / SKU is too long');
  }
  if (input.orderDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(input.orderDate))) {
    throw new Error('Order date is invalid');
  }
}

async function assertNotDuplicate(account: string, platform: string, orderId: string, excludeId?: number) {
  const rows = await sql`
    SELECT id FROM marketplace_orders
    WHERE account = ${account} AND platform = ${platform} AND LOWER(order_id) = LOWER(${orderId})
      AND (${excludeId ?? null}::bigint IS NULL OR id <> ${excludeId ?? null})
    LIMIT 1`;
  if (rows[0]) {
    throw new DuplicateOrderError(
      `Order ${orderId} is already added for this account on ${platform}. Duplicate orders are not allowed.`,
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
  await assertNotDuplicate(String(input.account).trim(), platform, orderId);
  try {
    const rows = await sql`
      INSERT INTO marketplace_orders
        (platform, account, order_id, product, qty, amount, status, order_date)
      VALUES
        (${platform}, ${String(input.account).trim()}, ${orderId},
         ${String(input.product).trim()}, ${Math.round(Number(input.qty || 1))},
         ${Number(input.amount || 0)}, ${normalizeOrderStatus(input.status)},
         ${input.orderDate || todayIST()}::date)
      RETURNING *, order_date::text AS order_date_text`;
    await sql`INSERT INTO marketplace_order_status_history (order_id, old_status, new_status) VALUES (${rows[0].id}, NULL, ${normalizeOrderStatus(input.status)})`.catch(() => null);
    return toOrder(rows[0]);
  } catch (error: any) {
    if (String(error?.message || '').includes('marketplace_orders_account_platform_order_key')) {
      throw new DuplicateOrderError(
        `Order ${orderId} is already added for this account on ${platform}. Duplicate orders are not allowed.`,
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
  const current = await sql`SELECT *, order_date::text AS order_date_text FROM marketplace_orders WHERE id = ${id}`;
  if (!current[0]) throw new Error('Order not found');
  const c = toOrder(current[0]);
  const platform = input.platform !== undefined ? String(input.platform).trim() : c.platform;
  const orderId = input.orderId !== undefined ? String(input.orderId).trim() : c.orderId;
  if (!orderId) throw new Error('Order ID is required');
  await assertNotDuplicate(input.account !== undefined ? String(input.account).trim() : c.account, platform, orderId, id);
  const rows = await sql`
    UPDATE marketplace_orders SET
      platform = ${platform},
      account = ${input.account !== undefined ? String(input.account).trim() : c.account},
      order_id = ${orderId},
      product = ${input.product !== undefined ? String(input.product).trim() : c.product},
      qty = ${input.qty !== undefined ? Math.round(Number(input.qty)) : c.qty},
      amount = ${input.amount !== undefined ? Number(input.amount) : c.amount},
      status = ${input.status !== undefined ? normalizeOrderStatus(input.status) : c.status},
      order_date = ${(input.orderDate || c.orderDate)}::date,
      updated_at = NOW()
    WHERE id = ${id}
    RETURNING *, order_date::text AS order_date_text`;
  const updated = toOrder(rows[0]);
  if (updated.status !== c.status) {
    await sql`INSERT INTO marketplace_order_status_history (order_id, old_status, new_status) VALUES (${id}, ${c.status}, ${updated.status})`.catch(() => null);
  }
  return updated;
}

export async function deleteMarketplaceOrder(id: number): Promise<void> {
  await ensureMarketplaceOrdersTable();
  await sql`DELETE FROM marketplace_orders WHERE id = ${id}`;
}

/** Single order by id (used before update/delete for stock reconcile). */
export async function getMarketplaceOrderById(
  id: number,
): Promise<MarketplaceOrder | null> {
  await ensureMarketplaceOrdersTable();
  const rows = await sql`
    SELECT *, order_date::text AS order_date_text
    FROM marketplace_orders WHERE id = ${id} LIMIT 1`;
  return rows[0] ? toOrder(rows[0]) : null;
}
