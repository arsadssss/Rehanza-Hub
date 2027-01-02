import { sql } from '@/lib/db';
import { ensureInventorySchema } from './inventory-migration';
import { getCanonicalAccounts, resolveCanonicalIds } from '@/lib/account-canonical';

export { ensureInventorySchema };

export async function getDefaultLowStockThreshold(): Promise<number> {
  try {
    const [row] = await sql`SELECT setting_value FROM app_settings WHERE setting_key = 'inventory_settings'`;
    const v = typeof row?.setting_value === 'string' ? JSON.parse(row.setting_value) : row?.setting_value;
    const n = Number(v?.defaultLowStockThreshold);
    return Number.isFinite(n) && n >= 0 ? n : 10;
  } catch { return 10; }
}

/**
 * Order -> inventory lifecycle (QA-03, audit batch 2).
 *
 * Desired-state reconciliation against order_stock_ledger, which
 * records what an order has ACTUALLY deducted/reserved per account +
 * SKU. Every create/update/delete recomputes the desired state from
 * the order's current account/product/qty/status and applies only the
 * signed delta, so:
 *   - qty or product/SKU or account changes adjust stock correctly,
 *   - cancel/RTO/return/delete restocks the amount really deducted
 *     (never the order's current qty, so no phantom stock),
 *   - shipped/delivered releases the reservation,
 *   - repeating the same PUT is a no-op (idempotent),
 *   - deduction is capped at available stock and the ledger records
 *     only what was really taken; a later update tops up if stock
 *     has arrived in the meantime.
 * Stock update + movement insert + ledger upsert for every affected
 * SKU run in ONE Neon transaction; a failure throws to the caller
 * instead of being swallowed. Unmatched/ambiguous SKU, missing
 * account and insufficient stock are reported in the result (and
 * logged), never silent.
 *
 * SKU matching is exact, or a single SKU appearing as a whole token
 * in the product text. Plain substring matching is gone: it could
 * pick the wrong pack (e.g. a shorter SKU inside a longer one).
 * Two or more token matches = ambiguous, nothing is deducted.
 *
 * Legacy orders (deducted before the ledger existed) are seeded from
 * their old "Order <platform>:<orderId>" movement notes on first
 * touch — net of restocks, current account scope only — without
 * touching historical stock.
 */

export interface OrderStockResult {
  /** True when stock/ledger now matches the desired state. */
  applied: boolean;
  /** Machine-readable flags: unmatched-sku, ambiguous-sku,
   *  account-not-found, insufficient-stock, missing-inventory-row. */
  warnings: string[];
  deductedQty: number;
  reservedQty: number;
  mainSku: string | null;
}

const RESTOCK_STATUSES = ['Cancelled', 'RTO', 'Return'];
const RESERVED_STATUSES = ['Upcoming', 'Pending', 'Ready to Ship'];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Exact match first; otherwise a unique whole-token match. */
function matchInventoryRow(rows: any[], product: string): { row: any | null; ambiguous: boolean } {
  const text = String(product || '').trim();
  if (!text) return { row: null, ambiguous: false };
  const exact = rows.filter(
    (r) => String(r.main_sku).trim().toLowerCase() === text.toLowerCase(),
  );
  if (exact.length === 1) return { row: exact[0], ambiguous: false };
  if (exact.length > 1) return { row: null, ambiguous: true };
  const tokenMatches = rows.filter((r) => {
    const sku = String(r.main_sku).trim();
    if (!sku) return false;
    const re = new RegExp(`(?<![A-Za-z0-9-])${escapeRegExp(sku)}(?![A-Za-z0-9-])`, 'i');
    return re.test(text);
  });
  const distinctSkus = new Set(tokenMatches.map((r) => String(r.main_sku).toLowerCase()));
  if (distinctSkus.size === 1) return { row: tokenMatches[0], ambiguous: false };
  return { row: null, ambiguous: distinctSkus.size > 1 };
}

/**
 * Seed ledger rows for a pre-ledger order from its legacy movement
 * notes. Only movements under the given account scope are used, so a
 * same platform+orderId in the other shop can never be restocked by
 * mistake. Inserts ledger rows only — stock itself is not touched.
 */
async function seedLedgerFromLegacyMovements(opts: {
  orderKey: string;
  legacyOrderKey: string;
  accountIds: string[];
}): Promise<void> {
  if (!opts.accountIds.length) return;
  const like = (prefix: string) =>
    `${prefix} ${opts.legacyOrderKey.replace(/[%_\\]/g, '\\$&')}%`;
  const moves = await sql`
    SELECT account_id, inventory_id, main_sku, notes,
           previous_quantity, new_quantity
    FROM inventory_movements
    WHERE account_id::text = ANY(${opts.accountIds})
      AND (notes LIKE ${like('Order')} OR notes LIKE ${like('Restock')})`;
  const noteRe = new RegExp(
    `^(Order|Restock) ${escapeRegExp(opts.legacyOrderKey)}( #\\d+)?$`,
  );
  const net = new Map<string, { accountId: string; inventoryId: any; mainSku: string; qty: number }>();
  for (const m of moves || []) {
    const match = noteRe.exec(String(m.notes || ''));
    if (!match) continue;
    const prev = Number(m.previous_quantity || 0);
    const next = Number(m.new_quantity || 0);
    // Actual available-stock movement, so the old zero-clamp and any
    // over-restock are already reflected in the net.
    const delta = match[1] === 'Order' ? prev - next : -(next - prev);
    const key = `${m.account_id}|${String(m.main_sku).toLowerCase()}`;
    const entry = net.get(key) || {
      accountId: String(m.account_id),
      inventoryId: m.inventory_id || null,
      mainSku: String(m.main_sku),
      qty: 0,
    };
    entry.qty += delta;
    if (m.inventory_id) entry.inventoryId = m.inventory_id;
    net.set(key, entry);
  }
  const inserts = [...net.values()]
    .filter((e) => e.qty > 0)
    .map((e) => sql`
      INSERT INTO order_stock_ledger
        (order_key, account_id, inventory_id, main_sku, deducted_qty, reserved_qty)
      VALUES (${opts.orderKey}, ${e.accountId}, ${e.inventoryId}, ${e.mainSku}, ${e.qty}, ${e.qty})
      ON CONFLICT (order_key, account_id, main_sku) DO NOTHING`);
  if (inserts.length) await sql.transaction(inserts);
}

export async function reconcileOrderStock(opts: {
  /** Stable order identity, e.g. `marketplace-order:<id>`. */
  orderKey: string;
  /** Pre-ledger key (`<platform>:<orderId>`) for seeding, if known. */
  legacyOrderKey?: string;
  accountName: string;
  /** Account names whose scope may hold legacy deductions (old + new). */
  seedAccountNames?: string[];
  product: string;
  qty: number;
  status: string;
}): Promise<OrderStockResult> {
  const warnings: string[] = [];
  await ensureInventorySchema();

  const accounts = await getCanonicalAccounts();
  const accountIds = resolveCanonicalIds(accounts, opts.accountName);
  if (!accountIds.length) {
    console.error(
      `reconcileOrderStock: account not found "${opts.accountName}" for ${opts.orderKey}`,
    );
    return {
      applied: false,
      warnings: ['account-not-found'],
      deductedQty: 0,
      reservedQty: 0,
      mainSku: null,
    };
  }

  let ledger = await sql`
    SELECT account_id, inventory_id, main_sku, deducted_qty, reserved_qty
    FROM order_stock_ledger WHERE order_key = ${opts.orderKey}`;
  if (!ledger.length && opts.legacyOrderKey) {
    const seedIds = [
      ...new Set(
        (opts.seedAccountNames?.length ? opts.seedAccountNames : [opts.accountName])
          .flatMap((name) => resolveCanonicalIds(accounts, name)),
      ),
    ];
    await seedLedgerFromLegacyMovements({
      orderKey: opts.orderKey,
      legacyOrderKey: opts.legacyOrderKey,
      accountIds: seedIds,
    });
    ledger = await sql`
      SELECT account_id, inventory_id, main_sku, deducted_qty, reserved_qty
      FROM order_stock_ledger WHERE order_key = ${opts.orderKey}`;
  }

  const restock = RESTOCK_STATUSES.includes(opts.status);
  const holdsReservation = RESERVED_STATUSES.includes(opts.status);
  const desiredQty = restock ? 0 : Math.max(1, Math.round(Number(opts.qty) || 1));

  // Inventory rows across the order's canonical account scope (alias
  // account ids included), primary account first.
  const invRows = await sql`
    SELECT id, account_id, main_sku, available_quantity, reserved_quantity,
           cost_price, location
    FROM inventory WHERE account_id::text = ANY(${accountIds})`;
  const primaryId = accountIds[0];
  const sortedInv = [...(invRows || [])].sort((a: any, b: any) =>
    String(a.account_id) === primaryId ? -1 : String(b.account_id) === primaryId ? 1 : 0,
  );

  let desiredRow: any = null;
  if (desiredQty > 0) {
    const matched = matchInventoryRow(sortedInv, opts.product);
    desiredRow = matched.row;
    if (!desiredRow) {
      warnings.push(matched.ambiguous ? 'ambiguous-sku' : 'unmatched-sku');
      console.error(
        `reconcileOrderStock: ${matched.ambiguous ? 'ambiguous' : 'unmatched'} SKU ` +
          `for ${opts.orderKey} product "${opts.product}" account "${opts.accountName}"`,
      );
    }
  }

  // Every ledger row must end at its target: the desired row at
  // (desiredQty, reserved if holding), all others at (0, 0) — that is
  // what restocks the old SKU/account on a product/account change.
  interface Target {
    accountId: string;
    mainSku: string;
    inventoryId: any;
    deducted: number;
    reserved: number;
    targetDeducted: number;
    targetReserved: number;
    inv: any | null;
  }
  const targets = new Map<string, Target>();
  for (const row of ledger || []) {
    const key = `${row.account_id}|${String(row.main_sku).toLowerCase()}`;
    targets.set(key, {
      accountId: String(row.account_id),
      mainSku: String(row.main_sku),
      inventoryId: row.inventory_id || null,
      deducted: Number(row.deducted_qty || 0),
      reserved: Number(row.reserved_qty || 0),
      targetDeducted: 0,
      targetReserved: 0,
      inv: null,
    });
  }
  if (desiredRow) {
    // A ledger row for the same SKU anywhere in this account's alias
    // scope IS the desired row — restocking one alias and deducting
    // another would be pure churn.
    const scoped = [...targets.values()].find(
      (t) =>
        accountIds.includes(t.accountId) &&
        t.mainSku.toLowerCase() === String(desiredRow.main_sku).toLowerCase(),
    );
    const key = scoped
      ? `${scoped.accountId}|${scoped.mainSku.toLowerCase()}`
      : `${desiredRow.account_id}|${String(desiredRow.main_sku).toLowerCase()}`;
    const existing = targets.get(key);
    if (existing) {
      existing.targetDeducted = desiredQty;
      existing.targetReserved = holdsReservation ? desiredQty : 0;
      if (existing.accountId === String(desiredRow.account_id)) {
        existing.inventoryId = desiredRow.id;
        existing.inv = desiredRow;
      }
    } else {
      targets.set(key, {
        accountId: String(desiredRow.account_id),
        mainSku: String(desiredRow.main_sku),
        inventoryId: desiredRow.id,
        deducted: 0,
        reserved: 0,
        targetDeducted: desiredQty,
        targetReserved: holdsReservation ? desiredQty : 0,
        inv: desiredRow,
      });
    }
  }

  // Resolve the inventory row for ledger targets outside the current
  // account scope (old account / old SKU) so they can be restocked.
  const unresolved = [...targets.values()].filter((t) => !t.inv);
  if (unresolved.length) {
    const rows = await sql`
      SELECT id, account_id, main_sku, available_quantity, reserved_quantity,
             cost_price, location
      FROM inventory
      WHERE account_id::text = ANY(${[...new Set(unresolved.map((t) => t.accountId))]})`;
    for (const t of unresolved) {
      t.inv =
        (rows || []).find(
          (r: any) =>
            String(r.account_id) === t.accountId &&
            String(r.main_sku).toLowerCase() === t.mainSku.toLowerCase(),
        ) ||
        sortedInv.find(
          (r: any) =>
            String(r.account_id) === t.accountId &&
            String(r.main_sku).toLowerCase() === t.mainSku.toLowerCase(),
        ) ||
        null;
      if (t.inv) t.inventoryId = t.inv.id;
    }
  }

  const writes: any[] = [];
  let finalDeducted = 0;
  let finalReserved = 0;

  for (const t of targets.values()) {
    if (!t.inv) {
      if (t.deducted > 0 || t.targetDeducted > 0) {
        warnings.push('missing-inventory-row');
        console.error(
          `reconcileOrderStock: inventory row missing for ${opts.orderKey} ` +
            `account ${t.accountId} SKU ${t.mainSku} (ledger deducted ${t.deducted})`,
        );
      }
      finalDeducted += t.deducted;
      finalReserved += t.reserved;
      continue;
    }

    const available = Number(t.inv.available_quantity || 0);
    const reservedNow = Number(t.inv.reserved_quantity || 0);

    // Cap a fresh deduction at what is actually available; the ledger
    // then holds only the real deduction, so restock can never
    // exceed it. A shortfall is flagged, and a later reconcile tops
    // up once stock exists.
    let newDeducted = t.targetDeducted;
    if (newDeducted > t.deducted && newDeducted - t.deducted > available) {
      newDeducted = t.deducted + Math.max(0, available);
      warnings.push('insufficient-stock');
      console.error(
        `reconcileOrderStock: insufficient stock for ${opts.orderKey} SKU ${t.mainSku}: ` +
          `wanted ${t.targetDeducted}, available ${available}, deducted ${newDeducted}`,
      );
    }
    const newReserved = Math.min(t.targetReserved, newDeducted);

    const availableDelta = -(newDeducted - t.deducted);
    // Reserved can never be driven below zero by this order alone.
    const reservedDelta = Math.max(newReserved - t.reserved, -reservedNow);
    const ledgerReserved = t.reserved + reservedDelta;

    finalDeducted += newDeducted;
    finalReserved += ledgerReserved;

    if (availableDelta === 0 && reservedDelta === 0 && newDeducted === t.deducted) {
      continue; // already in the desired state — idempotent no-op
    }

    const nextAvailable = available + availableDelta;
    const nextReserved = reservedNow + reservedDelta;
    writes.push(sql`
      UPDATE inventory
      SET available_quantity = available_quantity + ${availableDelta},
          reserved_quantity = GREATEST(0, reserved_quantity + ${reservedDelta}),
          updated_at = NOW()
      WHERE id = ${t.inv.id}`);
    writes.push(sql`
      INSERT INTO inventory_movements
        (account_id, inventory_id, main_sku, movement_type, quantity,
         previous_quantity, new_quantity, cost_price, location, reason, notes)
      VALUES
        (${t.accountId}, ${t.inv.id}, ${t.mainSku},
         ${availableDelta < 0 ? 'Stock Out' : availableDelta > 0 ? 'Stock In' : reservedDelta < 0 ? 'Reserved Release' : 'Reserved'},
         ${Math.abs(availableDelta)}, ${available}, ${nextAvailable},
         ${t.inv.cost_price || 0}, ${t.inv.location || 'Main Warehouse'},
         ${availableDelta > 0
           ? 'Order cancelled/returned/changed - restock'
           : availableDelta < 0
             ? 'Marketplace order'
             : 'Order reservation change'},
         ${`Order ${opts.orderKey}`})`);
    writes.push(sql`
      INSERT INTO order_stock_ledger
        (order_key, account_id, inventory_id, main_sku, deducted_qty, reserved_qty, updated_at)
      VALUES
        (${opts.orderKey}, ${t.accountId}, ${t.inv.id}, ${t.mainSku},
         ${newDeducted}, ${ledgerReserved}, NOW())
      ON CONFLICT (order_key, account_id, main_sku) DO UPDATE SET
        inventory_id = EXCLUDED.inventory_id,
        deducted_qty = EXCLUDED.deducted_qty,
        reserved_qty = EXCLUDED.reserved_qty,
        updated_at = NOW()`);
  }

  // One atomic batch: stock, movement audit and ledger move together
  // or not at all. Errors propagate to the caller (no silent swallow).
  if (writes.length) await sql.transaction(writes);

  return {
    applied: warnings.length === 0,
    warnings,
    deductedQty: finalDeducted,
    reservedQty: finalReserved,
    mainSku: desiredRow ? String(desiredRow.main_sku) : null,
  };
}

/**
 * Backwards-compatible wrapper for the old boolean API.
 * Prefer reconcileOrderStock: it reports warnings instead of a
 * silent false.
 */
export async function applyOrderStockChange(opts: {
  accountName: string; product: string; qty: number; orderKey: string; restock?: boolean;
}): Promise<boolean> {
  const result = await reconcileOrderStock({
    orderKey: opts.orderKey,
    accountName: opts.accountName,
    product: opts.product,
    qty: opts.qty,
    status: opts.restock ? 'Cancelled' : 'Pending',
  });
  return result.applied;
}

export interface InventoryItem {
  id: string;
  inventoryId?: string;
  mainSku: string;
  productName: string;
  category: string;
  costPrice: number;
  availableQuantity: number;
  reservedQuantity: number;
  totalQuantity: number;
  reorderLevel: number;
  inventoryValue: number;
  status: 'Healthy' | 'Low Stock' | 'Out of Stock';
  location: string;
  updatedAt?: string;
}

export interface InventoryKpis {
  totalInventoryValue: number;
  totalUnits: number;
  lowStockCount: number;
  outOfStockCount: number;
  reservedStockCount: number;
  totalSkus: number;
}

export interface StockMovement {
  id: string;
  inventoryId: string;
  mainSku: string;
  productName?: string;
  movementType: string;
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  costPrice: number;
  supplier: string | null;
  batchLot: string | null;
  location: string | null;
  reason: string | null;
  notes: string | null;
  createdAt: string;
}

export interface AddStockPayload {
  mainSku: string;
  quantity: number;
  costPrice?: number;
  supplier?: string;
  batchLot?: string;
  location?: string;
  notes?: string;
}

export interface AdjustStockPayload {
  mainSku: string;
  adjustmentType: string; // 'Damaged' | 'Lost' | 'Correction' | 'Manual Adjustment' | 'Other'
  adjustmentMode: 'set' | 'delta'; // 'set' sets exact total, 'delta' adds/subtracts
  quantity: number;
  reason: string;
  location?: string;
  notes?: string;
}

/**
 * 1. Fetch unified SKU-level Inventory Dataset + KPIs
 * Linked strictly to existing Products master (main_products / allproducts) by Main SKU.
 */
export async function getInventoryDataset(
  accountId: string,
  options?: {
    search?: string;
    category?: string;
    status?: string;
  }
): Promise<{
  summary: InventoryKpis;
  items: InventoryItem[];
  categories: string[];
}> {
  await ensureInventorySchema();
  const defaultThreshold = await getDefaultLowStockThreshold();

  // Teeno query ek dusre par nirbhar nahi hain — parallel chalao,
  // sequential 3 round trip ki jagah 1 round trip ka samay lagega.
  const [mainProducts, allProds, listingProducts, inventoryRows] = await Promise.all([
    // 1. Fetch Main Products (authoritative two-tier catalog)
    sql`
      SELECT
        mp.id,
        mp.name,
        mp.main_sku,
        COALESCE(mp.category, 'General') as category,
        COALESCE(AVG(NULLIF(ps.purchase_cost, 0)), 0)::numeric as avg_cost_price
      FROM main_products mp
      LEFT JOIN product_skus ps ON mp.id = ps.main_product_id
      WHERE mp.account_id = ${accountId}
      GROUP BY mp.id, mp.name, mp.main_sku, mp.category
      ORDER BY mp.created_at DESC;
    `,
    // 2. Fetch any active allproducts whose sku is not already in main_products
    sql`
      SELECT
        id,
        sku as main_sku,
        product_name as name,
        COALESCE(category, 'General') as category,
        COALESCE(cost_price, 0)::numeric as cost_price
      FROM allproducts
      WHERE account_id = ${accountId} AND is_deleted = false
      ORDER BY created_at DESC;
    `,
    // Current marketplace listings (251) are also inventory SKUs.
    sql`
      SELECT sku AS main_sku,
             COALESCE(MAX(title), sku) AS name,
             COALESCE(MAX(product_type), 'General') AS category,
             COALESCE(AVG(NULLIF(purchase_cost, 0)), 0)::numeric AS cost_price
      FROM product_skus
      WHERE account_id::text = ${accountId}
        AND product_type IN ('bottle', 'juicer', 'makhana')
      GROUP BY sku
      ORDER BY sku ASC
    `.catch(() => []),
    // 3. Fetch existing inventory rows
    sql`
      SELECT
        id,
        main_sku,
        available_quantity,
        reserved_quantity,
        reorder_level,
        cost_price,
        location,
        updated_at
      FROM inventory
      WHERE account_id = ${accountId};
    `,
  ]);

  const existingMainSkus = new Set(mainProducts.map((p: any) => p.main_sku.trim().toLowerCase()));

  // Combine product master records
  const masterProducts: Array<{
    id: string;
    name: string;
    mainSku: string;
    category: string;
    baseCost: number;
  }> = [];

  for (const mp of mainProducts) {
    masterProducts.push({
      id: mp.id,
      name: mp.name,
      mainSku: mp.main_sku,
      category: mp.category,
      baseCost: Number(mp.avg_cost_price || 0),
    });
  }

  for (const ap of allProds) {
    if (!existingMainSkus.has(ap.main_sku.trim().toLowerCase())) {
      masterProducts.push({
        id: ap.id,
        name: ap.name,
        mainSku: ap.main_sku,
        category: ap.category,
        baseCost: Number(ap.cost_price || 0),
      });
      existingMainSkus.add(ap.main_sku.trim().toLowerCase());
    }
  }

  for (const lp of listingProducts || []) {
    if (!existingMainSkus.has(lp.main_sku.trim().toLowerCase())) {
      masterProducts.push({
        id: `listing-${lp.main_sku}`,
        name: lp.name,
        mainSku: lp.main_sku,
        category: lp.category === 'bottle' ? 'Water Steel Bottles' : lp.category === 'juicer' ? 'Manual Hand Juicers' : lp.category === 'makhana' ? 'Makhana' : lp.category,
        baseCost: Number(lp.cost_price || 0),
      });
      existingMainSkus.add(lp.main_sku.trim().toLowerCase());
    }
  }

  const inventoryMap = new Map<string, any>();
  for (const row of inventoryRows) {
    inventoryMap.set(row.main_sku.trim().toLowerCase(), row);
  }

  // 4. Build unified inventory items
  const allItems: InventoryItem[] = masterProducts.map((prod) => {
    const inv = inventoryMap.get(prod.mainSku.trim().toLowerCase());
    const availableQuantity = inv ? Number(inv.available_quantity || 0) : 0;
    const reservedQuantity = inv ? Number(inv.reserved_quantity || 0) : 0;
    const totalQuantity = availableQuantity + reservedQuantity;
    const reorderLevel = inv && Number(inv.reorder_level) > 0 ? Number(inv.reorder_level) : defaultThreshold;
    const location = inv?.location || 'Main Warehouse';

    // Cost Price determination:
    // 1. Explicit inventory record cost_price (from Add Stock)
    // 2. Base cost from linked product_skus or allproducts
    // 3. 0 if missing
    let costPrice = 0;
    if (inv && Number(inv.cost_price) > 0) {
      costPrice = Math.round(Number(inv.cost_price) * 100) / 100;
    } else if (prod.baseCost > 0) {
      costPrice = Math.round(prod.baseCost * 100) / 100;
    }

    const inventoryValue = Math.round(availableQuantity * costPrice * 100) / 100;

    let status: 'Healthy' | 'Low Stock' | 'Out of Stock';
    if (availableQuantity === 0) {
      status = 'Out of Stock';
    } else if (availableQuantity <= reorderLevel) {
      status = 'Low Stock';
    } else {
      status = 'Healthy';
    }

    return {
      id: prod.id,
      inventoryId: inv?.id,
      mainSku: prod.mainSku,
      productName: prod.name,
      category: prod.category,
      costPrice,
      availableQuantity,
      reservedQuantity,
      totalQuantity,
      reorderLevel,
      inventoryValue,
      status,
      location,
      updatedAt: inv?.updated_at || undefined,
    };
  });

  // Also include any inventory record whose main_sku is not in products (e.g. direct inventory entries)
  for (const inv of inventoryRows) {
    const norm = inv.main_sku.trim().toLowerCase();
    if (!existingMainSkus.has(norm)) {
      const availableQuantity = Number(inv.available_quantity || 0);
      const reservedQuantity = Number(inv.reserved_quantity || 0);
      const totalQuantity = availableQuantity + reservedQuantity;
      const reorderLevel = Number(inv.reorder_level) > 0 ? Number(inv.reorder_level) : defaultThreshold;
      const costPrice = Math.round(Number(inv.cost_price || 0) * 100) / 100;
      const inventoryValue = Math.round(availableQuantity * costPrice * 100) / 100;

      let status: 'Healthy' | 'Low Stock' | 'Out of Stock';
      if (availableQuantity === 0) {
        status = 'Out of Stock';
      } else if (availableQuantity <= reorderLevel) {
        status = 'Low Stock';
      } else {
        status = 'Healthy';
      }

      allItems.push({
        id: inv.id,
        inventoryId: inv.id,
        mainSku: inv.main_sku,
        productName: inv.main_sku,
        category: 'No product linked',
        costPrice,
        availableQuantity,
        reservedQuantity,
        totalQuantity,
        reorderLevel,
        inventoryValue,
        status,
        location: inv.location || 'Main Warehouse',
        updatedAt: inv.updated_at,
      });
      existingMainSkus.add(norm);
    }
  }

  // 5. Calculate KPI Summary
  let totalInventoryValue = 0;
  let totalUnits = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let reservedStockCount = 0;

  for (const item of allItems) {
    totalInventoryValue += item.inventoryValue;
    totalUnits += item.availableQuantity;
    reservedStockCount += item.reservedQuantity;
    if (item.availableQuantity === 0) {
      outOfStockCount++;
    }
    if (item.availableQuantity > 0 && item.availableQuantity <= item.reorderLevel) {
      lowStockCount++;
    }
  }

  const summary: InventoryKpis = {
    totalInventoryValue: Math.round(totalInventoryValue * 100) / 100,
    totalUnits,
    lowStockCount,
    outOfStockCount,
    reservedStockCount,
    totalSkus: allItems.length,
  };

  // Distinct categories
  const categories = Array.from(new Set(allItems.map((i) => i.category).filter(Boolean))).sort();

  // 6. Apply search and filters
  let filtered = allItems;
  if (options?.search?.trim()) {
    const q = options.search.trim().toLowerCase();
    filtered = filtered.filter(
      (item) => item.mainSku.toLowerCase().includes(q) || item.productName.toLowerCase().includes(q)
    );
  }

  if (options?.category && options.category !== 'all') {
    filtered = filtered.filter((item) => item.category === options.category);
  }

  if (options?.status && options.status !== 'all') {
    filtered = filtered.filter((item) => item.status === options.status);
  }

  return {
    summary,
    items: filtered,
    categories,
  };
}

/**
 * 2. Add Stock (Atomic increment + Movement History)
 */
export async function addStockTransaction(
  accountId: string,
  payload: AddStockPayload
): Promise<{ inventory: any; movement: any }> {
  await ensureInventorySchema();

  const normSku = payload.mainSku?.trim();
  const quantityToAdd = Number(payload.quantity);
  const costPrice = payload.costPrice !== undefined ? Number(payload.costPrice) : undefined;

  if (!normSku) {
    throw new Error('Main SKU is required.');
  }
  if (!quantityToAdd || quantityToAdd <= 0 || !Number.isInteger(quantityToAdd)) {
    throw new Error('Quantity to add must be a positive integer.');
  }
  if (costPrice !== undefined && costPrice < 0) {
    throw new Error('Cost Price cannot be negative.');
  }

  // 1. Fetch current inventory row if exists
  const [existing] = await sql`
    SELECT id, available_quantity, reserved_quantity, reorder_level, cost_price, location
    FROM inventory
    WHERE account_id = ${accountId} AND LOWER(main_sku) = LOWER(${normSku});
  `;

  const previousQuantity = existing ? Number(existing.available_quantity || 0) : 0;
  const newQuantity = previousQuantity + quantityToAdd;
  const effectiveCost =
    costPrice !== undefined && costPrice > 0
      ? costPrice
      : existing && Number(existing.cost_price) > 0
      ? Number(existing.cost_price)
      : 0;

  const location = payload.location?.trim() || existing?.location || 'Main Warehouse';

  let inventoryRecord: any;

  if (existing) {
    const [updated] = await sql`
      UPDATE inventory
      SET 
        available_quantity = ${newQuantity},
        cost_price = ${effectiveCost},
        location = ${location},
        updated_at = NOW()
      WHERE id = ${existing.id}
      RETURNING *;
    `;
    inventoryRecord = updated;
  } else {
    const [inserted] = await sql`
      INSERT INTO inventory (
        account_id,
        main_sku,
        available_quantity,
        reserved_quantity,
        reorder_level,
        cost_price,
        location,
        created_at,
        updated_at
      ) VALUES (
        ${accountId},
        ${normSku},
        ${newQuantity},
        0,
        10,
        ${effectiveCost},
        ${location},
        NOW(),
        NOW()
      )
      RETURNING *;
    `;
    inventoryRecord = inserted;
  }

  // 2. Record Movement History
  const [movement] = await sql`
    INSERT INTO inventory_movements (
      account_id,
      inventory_id,
      main_sku,
      movement_type,
      quantity,
      previous_quantity,
      new_quantity,
      cost_price,
      supplier,
      batch_lot,
      location,
      reason,
      notes,
      created_at
    ) VALUES (
      ${accountId},
      ${inventoryRecord.id},
      ${normSku},
      'Stock In',
      ${quantityToAdd},
      ${previousQuantity},
      ${newQuantity},
      ${effectiveCost},
      ${payload.supplier?.trim() || null},
      ${payload.batchLot?.trim() || null},
      ${location},
      'Stock In',
      ${payload.notes?.trim() || null},
      NOW()
    )
    RETURNING *;
  `;

  return { inventory: inventoryRecord, movement };
}

/**
 * 3. Stock Adjustment (Atomic adjustment + Movement History)
 */
export async function adjustStockTransaction(
  accountId: string,
  payload: AdjustStockPayload
): Promise<{ inventory: any; movement: any }> {
  await ensureInventorySchema();

  const normSku = payload.mainSku?.trim();
  const quantityInput = Number(payload.quantity);
  const adjustmentType = payload.adjustmentType?.trim() || 'Adjustment';
  const reason = payload.reason?.trim();

  if (!normSku) {
    throw new Error('Main SKU is required.');
  }
  if (!reason) {
    throw new Error('Reason is required for stock adjustments.');
  }
  if (isNaN(quantityInput) || !Number.isInteger(quantityInput)) {
    throw new Error('Quantity must be an integer.');
  }

  // Fetch current inventory row
  const [existing] = await sql`
    SELECT id, available_quantity, reserved_quantity, reorder_level, cost_price, location
    FROM inventory
    WHERE account_id = ${accountId} AND LOWER(main_sku) = LOWER(${normSku});
  `;

  const previousQuantity = existing ? Number(existing.available_quantity || 0) : 0;
  let newQuantity: number;

  if (payload.adjustmentMode === 'set') {
    if (quantityInput < 0) {
      throw new Error('Available stock cannot be set to a negative number.');
    }
    newQuantity = quantityInput;
  } else {
    // delta mode
    newQuantity = previousQuantity + quantityInput;
    if (newQuantity < 0) {
      throw new Error(
        `Cannot reduce stock below 0. Current available stock is ${previousQuantity}, requested reduction is ${Math.abs(
          quantityInput
        )}.`
      );
    }
  }

  const delta = newQuantity - previousQuantity;
  const location = payload.location?.trim() || existing?.location || 'Main Warehouse';

  let inventoryRecord: any;

  if (existing) {
    const [updated] = await sql`
      UPDATE inventory
      SET 
        available_quantity = ${newQuantity},
        location = ${location},
        updated_at = NOW()
      WHERE id = ${existing.id}
      RETURNING *;
    `;
    inventoryRecord = updated;
  } else {
    const [inserted] = await sql`
      INSERT INTO inventory (
        account_id,
        main_sku,
        available_quantity,
        reserved_quantity,
        reorder_level,
        cost_price,
        location,
        created_at,
        updated_at
      ) VALUES (
        ${accountId},
        ${normSku},
        ${newQuantity},
        0,
        10,
        0,
        ${location},
        NOW(),
        NOW()
      )
      RETURNING *;
    `;
    inventoryRecord = inserted;
  }

  // Record movement
  const [movement] = await sql`
    INSERT INTO inventory_movements (
      account_id,
      inventory_id,
      main_sku,
      movement_type,
      quantity,
      previous_quantity,
      new_quantity,
      cost_price,
      supplier,
      batch_lot,
      location,
      reason,
      notes,
      created_at
    ) VALUES (
      ${accountId},
      ${inventoryRecord.id},
      ${normSku},
      ${adjustmentType},
      ${delta},
      ${previousQuantity},
      ${newQuantity},
      ${inventoryRecord.cost_price || 0},
      NULL,
      NULL,
      ${location},
      ${reason},
      ${payload.notes?.trim() || null},
      NOW()
    )
    RETURNING *;
  `;

  return { inventory: inventoryRecord, movement };
}

/**
 * 4. Get Movement History (Paginated / Filterable)
 */
export async function getInventoryMovements(
  accountId: string,
  options?: {
    mainSku?: string;
    movementType?: string;
    limit?: number;
    offset?: number;
  }
): Promise<{ movements: StockMovement[]; total: number }> {
  await ensureInventorySchema();

  const limit = options?.limit || 50;
  const offset = options?.offset || 0;
  const skuFilter = options?.mainSku?.trim() ? `%${options.mainSku.trim().toLowerCase()}%` : null;
  const typeFilter = options?.movementType && options.movementType !== 'all' ? options.movementType : null;

  const [countRes] = await sql`
    SELECT COUNT(*)::int as total
    FROM inventory_movements im
    WHERE im.account_id = ${accountId}
      AND (${skuFilter}::text IS NULL OR LOWER(im.main_sku) LIKE ${skuFilter})
      AND (${typeFilter}::text IS NULL OR im.movement_type = ${typeFilter});
  `;

  const rows = await sql`
    SELECT 
      im.id,
      im.inventory_id,
      im.main_sku,
      im.movement_type,
      im.quantity,
      im.previous_quantity,
      im.new_quantity,
      im.cost_price,
      im.supplier,
      im.batch_lot,
      im.location,
      im.reason,
      im.notes,
      im.created_at,
      COALESCE(mp.name, ap.product_name, im.main_sku) as product_name
    FROM inventory_movements im
    LEFT JOIN main_products mp ON LOWER(mp.main_sku) = LOWER(im.main_sku) AND mp.account_id = im.account_id
    LEFT JOIN allproducts ap ON LOWER(ap.sku) = LOWER(im.main_sku) AND ap.account_id::text = im.account_id
    WHERE im.account_id = ${accountId}
      AND (${skuFilter}::text IS NULL OR LOWER(im.main_sku) LIKE ${skuFilter})
      AND (${typeFilter}::text IS NULL OR im.movement_type = ${typeFilter})
    ORDER BY im.created_at DESC
    LIMIT ${limit} OFFSET ${offset};
  `;

  return {
    movements: rows.map((r: any) => ({
      id: r.id,
      inventoryId: r.inventory_id,
      mainSku: r.main_sku,
      productName: r.product_name,
      movementType: r.movement_type,
      quantity: Number(r.quantity),
      previousQuantity: Number(r.previous_quantity),
      newQuantity: Number(r.new_quantity),
      costPrice: Number(r.cost_price || 0),
      supplier: r.supplier,
      batchLot: r.batch_lot,
      location: r.location,
      reason: r.reason,
      notes: r.notes,
      createdAt: r.created_at,
    })),
    total: countRes?.total || 0,
  };
}

export interface UpdateInventoryPayload {
  mainSku: string;
  availableQuantity: number;
  reservedQuantity?: number;
  reorderLevel?: number;
  costPrice?: number;
  location?: string;
  reason?: string;
  notes?: string;
}

/**
 * 5. Update/Edit Inventory Record (Safely updates stock, reorder, location, with movement audit)
 */
export async function updateInventoryRecord(
  accountId: string,
  payload: UpdateInventoryPayload
): Promise<{ inventory: any; movement?: any }> {
  await ensureInventorySchema();

  const normSku = payload.mainSku?.trim();
  if (!normSku) {
    throw new Error('Main SKU is required.');
  }

  const availableQuantity = Number(payload.availableQuantity);
  const reservedQuantity = payload.reservedQuantity !== undefined ? Number(payload.reservedQuantity) : 0;
  const reorderLevel = payload.reorderLevel !== undefined ? Number(payload.reorderLevel) : 10;
  const costPrice = payload.costPrice !== undefined ? Number(payload.costPrice) : undefined;
  const location = payload.location?.trim() || 'Main Warehouse';
  const reason = payload.reason?.trim() || 'Manual inventory edit';

  if (isNaN(availableQuantity) || availableQuantity < 0) {
    throw new Error('Available Quantity cannot be negative.');
  }
  if (isNaN(reservedQuantity) || reservedQuantity < 0) {
    throw new Error('Reserved Quantity cannot be negative.');
  }
  if (isNaN(reorderLevel) || reorderLevel < 0) {
    throw new Error('Reorder Level cannot be negative.');
  }
  if (costPrice !== undefined && (isNaN(costPrice) || costPrice < 0)) {
    throw new Error('Cost Price cannot be negative.');
  }

  // Fetch current inventory record
  const [existing] = await sql`
    SELECT id, available_quantity, reserved_quantity, reorder_level, cost_price, location
    FROM inventory
    WHERE account_id = ${accountId} AND LOWER(main_sku) = LOWER(${normSku});
  `;

  const previousAvailable = existing ? Number(existing.available_quantity || 0) : 0;
  const delta = availableQuantity - previousAvailable;
  const effectiveCost =
    costPrice !== undefined && costPrice >= 0
      ? costPrice
      : existing && Number(existing.cost_price) > 0
      ? Number(existing.cost_price)
      : 0;

  let inventoryRecord: any;

  if (existing) {
    const [updated] = await sql`
      UPDATE inventory
      SET 
        available_quantity = ${availableQuantity},
        reserved_quantity = ${reservedQuantity},
        reorder_level = ${reorderLevel},
        cost_price = ${effectiveCost},
        location = ${location},
        updated_at = NOW()
      WHERE id = ${existing.id}
      RETURNING *;
    `;
    inventoryRecord = updated;
  } else {
    const [inserted] = await sql`
      INSERT INTO inventory (
        account_id,
        main_sku,
        available_quantity,
        reserved_quantity,
        reorder_level,
        cost_price,
        location,
        created_at,
        updated_at
      ) VALUES (
        ${accountId},
        ${normSku},
        ${availableQuantity},
        ${reservedQuantity},
        ${reorderLevel},
        ${effectiveCost},
        ${location},
        NOW(),
        NOW()
      )
      RETURNING *;
    `;
    inventoryRecord = inserted;
  }

  // If available quantity changed, record a movement history entry
  let movement: any = null;
  if (delta !== 0) {
    const [m] = await sql`
      INSERT INTO inventory_movements (
        account_id,
        inventory_id,
        main_sku,
        movement_type,
        quantity,
        previous_quantity,
        new_quantity,
        cost_price,
        supplier,
        batch_lot,
        location,
        reason,
        notes,
        created_at
      ) VALUES (
        ${accountId},
        ${inventoryRecord.id},
        ${normSku},
        'Adjustment',
        ${delta},
        ${previousAvailable},
        ${availableQuantity},
        ${effectiveCost},
        NULL,
        NULL,
        ${location},
        ${reason},
        ${payload.notes?.trim() || null},
        NOW()
      )
      RETURNING *;
    `;
    movement = m;
  }

  return { inventory: inventoryRecord, movement };
}

/**
 * 6. Delete Inventory Record (Deletes only the inventory row; product catalog in Products is preserved)
 */
export async function deleteInventoryRecord(
  accountId: string,
  mainSku: string
): Promise<{ success: boolean; deletedSku: string }> {
  await ensureInventorySchema();

  const normSku = mainSku?.trim();
  if (!normSku) {
    throw new Error('Main SKU is required.');
  }

  // Movement history is audit history and is preserved.
  await sql`
    DELETE FROM inventory
    WHERE account_id = ${accountId} AND LOWER(main_sku) = LOWER(${normSku});
  `;

  return { success: true, deletedSku: normSku };
}

