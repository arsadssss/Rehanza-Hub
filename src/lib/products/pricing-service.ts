import { sql } from '@/lib/db';
import { PRICING, type PricingPlatform } from '@/lib/pricing-data';

/**
 * Editable pricing entries (Products page > Pricing section, owner order
 * 17 Dec 2026). One row = one pack price on one platform under one
 * product+variant group. Table is self-applying (same pattern as
 * listings-service); first GET seeds it from src/lib/pricing-data.ts.
 */

export const PRICING_PLATFORMS: PricingPlatform[] = ['Amazon', 'Flipkart', 'Meesho', 'Myntra'];

export interface PricingEntry {
  id: number;
  platform: string;
  product: string;
  variant: string;
  source: string | null;
  pack: string;
  cost: number | null;
  price: number | null;
  mrp: number | null;
  bank: number | null;
  profit: number | null;
  margin: number | null;
  note: string | null;
  sortOrder: number;
}

export interface PricingEntryInput {
  platform?: string;
  product?: string;
  variant?: string;
  source?: string | null;
  pack?: string;
  cost?: number | null;
  price?: number | null;
  mrp?: number | null;
  bank?: number | null;
  profit?: number | null;
  margin?: number | null;
  note?: string | null;
}

let ensurePromise: Promise<boolean> | null = null;

export function ensurePricingTable(): Promise<boolean> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      try {
        await sql`
          CREATE TABLE IF NOT EXISTS pricing_entries (
            id BIGSERIAL PRIMARY KEY,
            platform TEXT NOT NULL,
            product TEXT NOT NULL,
            variant TEXT NOT NULL DEFAULT '',
            source TEXT,
            pack TEXT NOT NULL,
            cost NUMERIC,
            price NUMERIC,
            mrp NUMERIC,
            bank NUMERIC,
            profit NUMERIC,
            margin NUMERIC,
            note TEXT,
            sort_order INT NOT NULL DEFAULT 0,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )`;
        await sql`ALTER TABLE pricing_entries ADD COLUMN IF NOT EXISTS mrp NUMERIC`;
        const existing = await sql`SELECT COUNT(*)::int AS n FROM pricing_entries`;
        if (!existing[0] || existing[0].n === 0) {
          let order = 0;
          for (const platform of PRICING_PLATFORMS) {
            for (const group of PRICING[platform]) {
              for (const row of group.rows) {
                const margin =
                  row.profit !== null && row.bank
                    ? Math.round((row.profit / row.bank) * 100)
                    : null;
                await sql`
                  INSERT INTO pricing_entries
                    (platform, product, variant, source, pack, cost, price, mrp, bank, profit, margin, note, sort_order)
                  VALUES
                    (${platform}, ${group.product}, ${group.variant}, ${group.source},
                     ${row.pack}, ${row.cost}, ${row.price}, ${row.mrp ?? null}, ${row.bank}, ${row.profit},
                     ${margin}, ${row.note || null}, ${order++})`;
              }
            }
          }
        }
        return true;
      } catch (error) {
        console.error('ensurePricingTable failed:', error);
        ensurePromise = null;
        return false;
      }
    })();
  }
  return ensurePromise;
}

function toEntry(r: any): PricingEntry {
  const num = (v: any) => (v === null || v === undefined ? null : Number(v));
  return {
    id: Number(r.id),
    platform: r.platform,
    product: r.product,
    variant: r.variant || '',
    source: r.source,
    pack: r.pack,
    cost: num(r.cost),
    price: num(r.price),
    mrp: num(r.mrp),
    bank: num(r.bank),
    profit: num(r.profit),
    margin: num(r.margin),
    note: r.note,
    sortOrder: Number(r.sort_order || 0),
  };
}

export async function getPricingEntries(): Promise<PricingEntry[]> {
  await ensurePricingTable();
  const rows = await sql`
    SELECT * FROM pricing_entries
    ORDER BY sort_order ASC, id ASC`;
  return rows.map(toEntry);
}

function cleanNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function validate(input: PricingEntryInput, partial: boolean) {
  const platform = String(input.platform || '').trim();
  if (!partial || input.platform !== undefined) {
    if (!PRICING_PLATFORMS.includes(platform as PricingPlatform)) {
      throw new Error('Platform sahi chuno (Amazon/Flipkart/Meesho/Myntra)');
    }
  }
  if (!partial) {
    if (!String(input.product || '').trim()) throw new Error('Product is required');
    if (!String(input.pack || '').trim()) throw new Error('Pack is required');
  }
}

export async function createPricingEntry(input: PricingEntryInput): Promise<PricingEntry> {
  await ensurePricingTable();
  validate(input, false);
  const maxRows = await sql`SELECT COALESCE(MAX(sort_order), -1)::int AS m FROM pricing_entries`;
  const sortOrder = (maxRows[0]?.m ?? -1) + 1;
  const rows = await sql`
    INSERT INTO pricing_entries
      (platform, product, variant, source, pack, cost, price, mrp, bank, profit, margin, note, sort_order)
    VALUES
      (${String(input.platform).trim()}, ${String(input.product).trim()},
       ${String(input.variant || '').trim()}, ${input.source?.trim() || 'Manual'},
       ${String(input.pack).trim()}, ${cleanNum(input.cost)}, ${cleanNum(input.price)}, ${cleanNum(input.mrp)},
       ${cleanNum(input.bank)}, ${cleanNum(input.profit)}, ${cleanNum(input.margin)},
       ${input.note?.trim() || null}, ${sortOrder})
    RETURNING *`;
  return toEntry(rows[0]);
}

export async function updatePricingEntry(id: number, input: PricingEntryInput): Promise<PricingEntry> {
  await ensurePricingTable();
  validate(input, true);
  const current = await sql`SELECT * FROM pricing_entries WHERE id = ${id}`;
  if (!current[0]) throw new Error('Pricing row not found');
  const c = toEntry(current[0]);
  const rows = await sql`
    UPDATE pricing_entries SET
      platform = ${input.platform !== undefined ? String(input.platform).trim() : c.platform},
      product = ${input.product !== undefined ? String(input.product).trim() : c.product},
      variant = ${input.variant !== undefined ? String(input.variant).trim() : c.variant},
      source = ${input.source !== undefined ? input.source?.trim() || null : c.source},
      pack = ${input.pack !== undefined ? String(input.pack).trim() : c.pack},
      cost = ${input.cost !== undefined ? cleanNum(input.cost) : c.cost},
      price = ${input.price !== undefined ? cleanNum(input.price) : c.price},
      mrp = ${input.mrp !== undefined ? cleanNum(input.mrp) : c.mrp},
      bank = ${input.bank !== undefined ? cleanNum(input.bank) : c.bank},
      profit = ${input.profit !== undefined ? cleanNum(input.profit) : c.profit},
      margin = ${input.margin !== undefined ? cleanNum(input.margin) : c.margin},
      note = ${input.note !== undefined ? input.note?.trim() || null : c.note},
      updated_at = NOW()
    WHERE id = ${id}
    RETURNING *`;
  return toEntry(rows[0]);
}

export async function deletePricingEntry(id: number): Promise<void> {
  await ensurePricingTable();
  await sql`DELETE FROM pricing_entries WHERE id = ${id}`;
}
