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
  account: string;
  updatedAt: string | null;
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
  account?: string;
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
        await sql`ALTER TABLE pricing_entries ADD COLUMN IF NOT EXISTS account TEXT NOT NULL DEFAULT 'Both Accounts'`;
        await sql`
          CREATE TABLE IF NOT EXISTS pricing_deleted_keys (
            key TEXT PRIMARY KEY,
            deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )`;
        // Versioned seed sync (17 Dec 2026): rename old variant labels, insert
        // missing seed rows, and fill only NULL mrp/bank/profit/margin on
        // existing rows. Values the owner edited are never overwritten.
        await sql`
          UPDATE pricing_entries SET variant = 'With Ads + Promo'
          WHERE variant IN ('Ads + Promo (5%)', 'Live Price (Panel)', 'Formula (15% margin)', 'Updated Pricing')`;
        await sql`
          UPDATE pricing_entries SET variant = 'Without Ads + Promo'
          WHERE variant IN ('Bina Ads + Promo')`;
        // 1 Jan 2027 seed refresh (Sir order): Amazon/Flipkart Lifestyle bottle
        // Low/Medium/High naye rate. Purani bottle rows ek baar hata kar nayi
        // seed rows aayengi; marker ke baad owner edits kabhi overwrite nahi honge.
        const marker = await sql`SELECT key FROM pricing_deleted_keys WHERE key = 'seed-refresh-2027-01-01-bottle-ladder'`;
        if (!marker.length) {
          await sql`DELETE FROM pricing_entries WHERE product = 'Water Steel Bottle' AND platform IN ('Amazon', 'Flipkart')`;
          await sql`INSERT INTO pricing_deleted_keys (key) VALUES ('seed-refresh-2027-01-01-bottle-ladder') ON CONFLICT (key) DO NOTHING`;
        }
        const existing = await sql`SELECT id, account, platform, product, variant, pack, mrp, bank, profit, margin, sort_order FROM pricing_entries`;
        const deleted = await sql`SELECT key FROM pricing_deleted_keys`.catch(() => []);
        const deletedKeys = new Set((deleted || []).map((r: any) => String(r.key)));
        const byKey = new Map(existing.map((r: any) => [`${r.account || 'Both Accounts'}|${r.platform}|${r.product}|${r.variant}|${r.pack}`, r]));
        let order = existing.reduce((m: number, r: any) => Math.max(m, Number(r.sort_order ?? -1)), -1) + 1;
        const writes: any[] = [];
        for (const platform of PRICING_PLATFORMS) {
          for (const group of PRICING[platform]) {
            for (const row of group.rows) {
              const margin = row.profit !== null && row.bank && row.bank > row.profit ? Math.round((row.profit / (row.bank - row.profit)) * 100) : null;
              const seedKey = `Both Accounts|${platform}|${group.product}|${group.variant}|${row.pack}`;
              const found: any = byKey.get(seedKey);
              if (!found && !deletedKeys.has(seedKey)) {
                writes.push(sql`INSERT INTO pricing_entries (account, platform, product, variant, source, pack, cost, price, mrp, bank, profit, margin, note, sort_order) VALUES (${'Both Accounts'}, ${platform}, ${group.product}, ${group.variant}, ${group.source}, ${row.pack}, ${row.cost}, ${row.price}, ${row.mrp ?? null}, ${row.bank}, ${row.profit}, ${margin}, ${row.note || null}, ${order++})`);
              } else if (found.mrp == null || found.bank == null || found.profit == null || found.margin == null) {
                writes.push(sql`UPDATE pricing_entries SET mrp = COALESCE(mrp, ${row.mrp ?? null}), bank = COALESCE(bank, ${row.bank}), profit = COALESCE(profit, ${row.profit}), margin = COALESCE(margin, ${margin}) WHERE id = ${found.id}`);
              }
            }
          }
        }
        if (writes.length) await sql.transaction(writes);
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
    account: r.account || 'Both Accounts',
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : null,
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

function deriveProfitMargin(input: PricingEntryInput, current?: PricingEntry) {
  const bank = input.bank !== undefined ? cleanNum(input.bank) : current?.bank ?? null;
  const cost = input.cost !== undefined ? cleanNum(input.cost) : current?.cost ?? null;
  const profit = input.profit !== undefined && input.profit !== null
    ? cleanNum(input.profit)
    : bank !== null && cost !== null ? Math.round((bank - cost) * 100) / 100 : current?.profit ?? null;
  const margin = profit !== null && bank !== null && bank > profit
    ? Math.round((profit / (bank - profit)) * 100)
    : input.margin !== undefined ? cleanNum(input.margin) : current?.margin ?? null;
  return { profit, margin };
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
      throw new Error('Choose a valid platform (Amazon/Flipkart/Meesho/Myntra)');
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
      (account, platform, product, variant, source, pack, cost, price, mrp, bank, profit, margin, note, sort_order)
    VALUES
      (${input.account?.trim() || 'Both Accounts'}, ${String(input.platform).trim()}, ${String(input.product).trim()},
       ${String(input.variant || '').trim()}, ${input.source?.trim() || 'Manual'},
       ${String(input.pack).trim()}, ${cleanNum(input.cost)}, ${cleanNum(input.price)}, ${cleanNum(input.mrp)},
       ${cleanNum(input.bank)}, ${deriveProfitMargin(input).profit}, ${deriveProfitMargin(input).margin},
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
      account = ${input.account !== undefined ? input.account.trim() || 'Both Accounts' : c.account},
      platform = ${input.platform !== undefined ? String(input.platform).trim() : c.platform},
      product = ${input.product !== undefined ? String(input.product).trim() : c.product},
      variant = ${input.variant !== undefined ? String(input.variant).trim() : c.variant},
      source = ${input.source !== undefined ? input.source?.trim() || null : c.source},
      pack = ${input.pack !== undefined ? String(input.pack).trim() : c.pack},
      cost = ${input.cost !== undefined ? cleanNum(input.cost) : c.cost},
      price = ${input.price !== undefined ? cleanNum(input.price) : c.price},
      mrp = ${input.mrp !== undefined ? cleanNum(input.mrp) : c.mrp},
      bank = ${input.bank !== undefined ? cleanNum(input.bank) : c.bank},
      profit = ${deriveProfitMargin(input, c).profit},
      margin = ${deriveProfitMargin(input, c).margin},
      note = ${input.note !== undefined ? input.note?.trim() || null : c.note},
      updated_at = NOW()
    WHERE id = ${id}
    RETURNING *`;
  return toEntry(rows[0]);
}

export async function deletePricingEntry(id: number): Promise<void> {
  await ensurePricingTable();
  const rows = await sql`SELECT account, platform, product, variant, pack FROM pricing_entries WHERE id = ${id}`;
  if (rows[0]) {
    const r = rows[0];
    const key = `${r.account || 'Both Accounts'}|${r.platform}|${r.product}|${r.variant}|${r.pack}`;
    await sql`INSERT INTO pricing_deleted_keys (key) VALUES (${key}) ON CONFLICT (key) DO NOTHING`;
  }
  await sql`DELETE FROM pricing_entries WHERE id = ${id}`;
}
