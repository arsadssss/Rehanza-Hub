import { sql } from '@/lib/db';

/**
 * Idempotent schema migration for SKU-level Inventory and Stock Movements.
 * Memoized per server instance: pehle ye 5 DDL query HAR inventory call
 * par sequential chalti thi (dashboard me 3 account x 5 = 15 round trip
 * sirf schema check ke) — ab instance me ek baar, ek hi transaction me.
 */
let ensurePromise: Promise<void> | null = null;

export function ensureInventorySchema(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      await sql.transaction([
        // 1. Inventory Table
        sql`
          CREATE TABLE IF NOT EXISTS inventory (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            account_id VARCHAR NOT NULL,
            main_sku VARCHAR NOT NULL,
            available_quantity INTEGER NOT NULL DEFAULT 0,
            reserved_quantity INTEGER NOT NULL DEFAULT 0,
            reorder_level INTEGER NOT NULL DEFAULT 10,
            cost_price NUMERIC(12, 2) DEFAULT 0,
            location VARCHAR DEFAULT 'Main Warehouse',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            CONSTRAINT uq_inventory_account_sku UNIQUE (account_id, main_sku)
          );
        `,
        // 2. Inventory Movements Table
        sql`
          CREATE TABLE IF NOT EXISTS inventory_movements (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            account_id VARCHAR NOT NULL,
            inventory_id UUID REFERENCES inventory(id) ON DELETE CASCADE,
            main_sku VARCHAR NOT NULL,
            movement_type VARCHAR NOT NULL,
            quantity INTEGER NOT NULL,
            previous_quantity INTEGER NOT NULL,
            new_quantity INTEGER NOT NULL,
            cost_price NUMERIC(12, 2) DEFAULT 0,
            supplier VARCHAR,
            batch_lot VARCHAR,
            location VARCHAR,
            reason VARCHAR,
            notes TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `,
        // 3. Performance Indexes
        sql`
          CREATE INDEX IF NOT EXISTS idx_inventory_account_sku
          ON inventory(account_id, main_sku);
        `,
        sql`
          CREATE INDEX IF NOT EXISTS idx_inventory_movements_account_sku
          ON inventory_movements(account_id, main_sku);
        `,
        sql`
          CREATE INDEX IF NOT EXISTS idx_inventory_movements_created_at
          ON inventory_movements(account_id, created_at DESC);
        `,
        // 4. Order stock ledger (QA-03): what each marketplace order has
        // ACTUALLY deducted / reserved, per account + SKU. Restock and
        // qty/product changes reconcile against this, never against the
        // order's current qty. Rows are seeded from legacy movement
        // notes on first touch; historical stock is never rebuilt.
        sql`
          CREATE TABLE IF NOT EXISTS order_stock_ledger (
            order_key TEXT NOT NULL,
            account_id VARCHAR NOT NULL,
            inventory_id UUID,
            main_sku VARCHAR NOT NULL,
            deducted_qty INTEGER NOT NULL DEFAULT 0,
            reserved_qty INTEGER NOT NULL DEFAULT 0,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (order_key, account_id, main_sku)
          );
        `,
      ]);
    })().catch((error) => {
      ensurePromise = null;
      throw error;
    });
  }
  return ensurePromise;
}
