import { sql } from '@/lib/db';
import {
  classifyAccountName,
  groupCanonicalAccounts,
  resolveCanonicalIds,
  type CanonicalAccountKey,
} from '@/lib/account-canonical';

/**
 * Platform listings for the redesigned Products page (owner order 16 Dec 2026).
 *
 * One row = one SKU listing on one platform under one shop account.
 * Stored in the existing product_skus table (account_id + sku + title +
 * platform already existed) extended additively with listing columns.
 * New listings are marked by product_type IN ('bottle','juicer','makhana');
 * rows without product_type are OLD products (purge candidates) and are
 * never shown on the new page.
 *
 * Only three product types are allowed right now: Water Steel Bottles,
 * Manual Hand Juicers, Makhana. Other products must not be added until
 * the owner says so.
 */

export const LISTING_PLATFORMS = ['Meesho', 'Flipkart', 'Amazon', 'Myntra'] as const;
export type ListingPlatform = (typeof LISTING_PLATFORMS)[number];

export const PRODUCT_TYPES = [
  { key: 'bottle', label: 'Water Steel Bottles' },
  { key: 'juicer', label: 'Manual Hand Juicers' },
  { key: 'makhana', label: 'Makhana' },
] as const;
export type ProductTypeKey = (typeof PRODUCT_TYPES)[number]['key'];

/** Shops resolved through the canonical account resolver (QA-01/QA-13):
 *  alias account names (RehanzaHome, rehanzacollection, ...) count as
 *  Lifestyle; anything else is 'unmapped', never silently dropped. */
export const SHOP_DEFS = [
  { key: 'shop', label: 'Rehanza Shop', email: 'rehanza.shop@gmail.com' },
  { key: 'lifestyle', label: 'Rehanza Lifestyle', email: 'rehanzaofficial@gmail.com' },
] as const;
export type ShopKey = (typeof SHOP_DEFS)[number]['key'];

export interface ListingRecord {
  id: string;
  accountId: string;
  accountName: string;
  shopKey: CanonicalAccountKey;
  shopLabel: string;
  shopEmail: string | null;
  sku: string;
  title: string | null;
  platform: string;
  productType: ProductTypeKey;
  variant: string | null;
  price: number | null;
  mrp: number | null;
  stock: number | null;
  listingStatus: string | null;
  listingUrl: string | null;
  imageUrl: string | null;
  source: string | null;
  updatedAt: string;
}

export interface ListingInput {
  platform: string;
  account?: string; // shop key, email, or account name/id
  productType: string;
  sku: string;
  title?: string;
  variant?: string;
  price?: number | null;
  mrp?: number | null;
  stock?: number | null;
  status?: string;
  listingUrl?: string;
  imageUrl?: string;
}

let ensurePromise: Promise<boolean> | null = null;

/**
 * Self-applying listing columns on product_skus (same pattern as
 * src/lib/user-profile.ts). Manual SQL fallback if DB user cannot ALTER:
 *   ALTER TABLE product_skus ADD COLUMN IF NOT EXISTS product_type TEXT;
 *   ... price NUMERIC, mrp NUMERIC, stock INT, variant TEXT,
 *       listing_status TEXT, listing_url TEXT, image_url TEXT, source TEXT;
 */
export function ensureProductListingColumns(): Promise<boolean> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      try {
        await sql`ALTER TABLE product_skus ADD COLUMN IF NOT EXISTS product_type TEXT`;
        await sql`ALTER TABLE product_skus ADD COLUMN IF NOT EXISTS variant TEXT`;
        await sql`ALTER TABLE product_skus ADD COLUMN IF NOT EXISTS price NUMERIC`;
        await sql`ALTER TABLE product_skus ADD COLUMN IF NOT EXISTS mrp NUMERIC`;
        await sql`ALTER TABLE product_skus ADD COLUMN IF NOT EXISTS stock INT`;
        await sql`ALTER TABLE product_skus ADD COLUMN IF NOT EXISTS listing_status TEXT`;
        await sql`ALTER TABLE product_skus ADD COLUMN IF NOT EXISTS listing_url TEXT`;
        await sql`ALTER TABLE product_skus ADD COLUMN IF NOT EXISTS image_url TEXT`;
        await sql`ALTER TABLE product_skus ADD COLUMN IF NOT EXISTS source TEXT`;
        // Fix 16 Dec 2026 (owner approved): old DB unique rule was
        // (account_id, sku) — same SKU on another platform was rejected
        // (9 Meesho listings failed vs Flipkart SKUs). Replace with
        // (account_id, platform, sku).
        await sql`ALTER TABLE product_skus DROP CONSTRAINT IF EXISTS uq_product_skus_acc_sku`;
        await sql`
          DO $$
          DECLARE c RECORD;
          BEGIN
            FOR c IN
              SELECT con.conname
                FROM pg_constraint con
                JOIN pg_class rel ON rel.oid = con.conrelid
               WHERE rel.relname = 'product_skus'
                 AND con.contype = 'u'
                 AND (
                   SELECT array_agg(att.attname ORDER BY att.attname)
                     FROM unnest(con.conkey) AS k(attnum)
                     JOIN pg_attribute att
                       ON att.attrelid = rel.oid AND att.attnum = k.attnum
                 ) = ARRAY['account_id','sku']
            LOOP
              EXECUTE 'ALTER TABLE product_skus DROP CONSTRAINT ' || quote_ident(c.conname);
            END LOOP;
            -- Same rule may exist as a plain unique index instead.
            FOR c IN
              SELECT idx.relname AS conname
                FROM pg_index ix
                JOIN pg_class idx ON idx.oid = ix.indexrelid
                JOIN pg_class rel ON rel.oid = ix.indrelid
               WHERE rel.relname = 'product_skus'
                 AND ix.indisunique
                 AND NOT ix.indisprimary
                 AND (
                   SELECT array_agg(att.attname ORDER BY att.attname)
                     FROM unnest(string_to_array(ix.indkey::text, ' ')::int[]) AS k(attnum)
                     JOIN pg_attribute att
                       ON att.attrelid = rel.oid AND att.attnum = k.attnum
                 ) = ARRAY['account_id','sku']
            LOOP
              EXECUTE 'DROP INDEX IF EXISTS ' || quote_ident(c.conname);
            END LOOP;
          END $$`;
        await sql`
          CREATE UNIQUE INDEX IF NOT EXISTS product_skus_account_platform_sku_key
            ON product_skus (account_id, platform, LOWER(sku))`;
        return true;
      } catch (error) {
        console.error('ensureProductListingColumns failed:', error);
        ensurePromise = null;
        return false;
      }
    })();
  }
  return ensurePromise;
}

export function normalizePlatform(value: unknown): ListingPlatform | null {
  const v = String(value || '').trim().toLowerCase();
  return LISTING_PLATFORMS.find((p) => p.toLowerCase() === v) || null;
}

export function normalizeProductType(value: unknown): ProductTypeKey | null {
  const v = String(value || '').trim().toLowerCase();
  if (['bottle', 'bottles', 'water steel bottles', 'steel bottle'].includes(v)) return 'bottle';
  if (['juicer', 'juicers', 'manual hand juicers', 'hand juicer'].includes(v)) return 'juicer';
  if (v === 'makhana') return 'makhana';
  return null;
}

interface AccountRow { id: string; name: string }

async function getAccounts(): Promise<AccountRow[]> {
  return sql`SELECT id::text AS id, name FROM accounts ORDER BY name ASC`;
}

function shopForAccount(name: string): { key: CanonicalAccountKey; label: string; email: string | null } {
  const key = classifyAccountName(name);
  const def = SHOP_DEFS.find((s) => s.key === key);
  return def
    ? { key: def.key, label: def.label, email: def.email }
    : { key: 'unmapped', label: name || 'Unknown account', email: null };
}

/** Resolve import/UI account reference (shop key, email, name, or id) to an account row. */
function resolveAccount(accounts: AccountRow[], ref: string | undefined): AccountRow | null {
  if (!ref) return null;
  const v = String(ref).trim().toLowerCase();
  const byId = accounts.find((a) => a.id === ref);
  if (byId) return byId;
  // Legacy alias: Lifestyle email was corrected to rehanzaofficial@gmail.com
  // (owner, 16 Dec 2026); old import files may still carry the collection email.
  const refNorm = v === 'rehanzacollection@gmail.com' ? 'rehanzaofficial@gmail.com' : v;
  const def = SHOP_DEFS.find((s) => s.key === refNorm || s.email === refNorm || s.label.toLowerCase() === refNorm);
  const canonical = groupCanonicalAccounts(accounts);
  if (def) {
    const group = canonical.find((a) => a.canonical === def.key);
    return group ? accounts.find((a) => a.id === group.id) || null : null;
  }
  if (v === 'unmapped') return null; // never guess an unmapped account for a write
  const byName = accounts.find((a) => (a.name || '').toLowerCase() === v);
  if (byName) return byName;
  // Alias name (e.g. "RehanzaHome") resolves to that shop's primary account.
  const ids = resolveCanonicalIds(canonical, ref);
  return ids.length ? accounts.find((a) => a.id === ids[0]) || null : null;
}

function mapRow(r: any): ListingRecord {
  const shop = shopForAccount(r.account_name || '');
  return {
    id: r.id,
    accountId: r.account_id,
    accountName: r.account_name || '',
    shopKey: shop.key,
    shopLabel: shop.label,
    shopEmail: shop.email,
    sku: r.sku,
    title: r.title,
    platform: r.platform,
    productType: r.product_type,
    variant: r.variant,
    price: r.price == null ? null : Number(r.price),
    mrp: r.mrp == null ? null : Number(r.mrp),
    stock: r.stock == null ? null : Number(r.stock),
    listingStatus: r.listing_status,
    listingUrl: r.listing_url,
    imageUrl: r.image_url,
    source: r.source,
    updatedAt: r.updated_at,
  };
}

export interface ListingFilters {
  platform?: string;
  account?: string; // shop key or account id
  type?: string;
  search?: string;
}

export async function getListings(filters: ListingFilters) {
  await ensureProductListingColumns();
  const accounts = await getAccounts();

  const where: string[] = [`ps.product_type IN ('bottle','juicer','makhana')`];
  const params: any[] = [];
  const add = (clause: string, value: any) => {
    params.push(value);
    where.push(clause.replace('?', `$${params.length}`));
  };

  const platform = filters.platform && filters.platform !== 'all'
    ? normalizePlatform(filters.platform) : null;
  if (platform) add('ps.platform = ?', platform);

  const type = filters.type && filters.type !== 'all'
    ? normalizeProductType(filters.type) : null;
  if (type) add('ps.product_type = ?', type);

  const canonicalAccounts = groupCanonicalAccounts(accounts);
  const selectedIds = filters.account && filters.account !== 'all'
    ? resolveCanonicalIds(canonicalAccounts, filters.account)
    : null;
  if (selectedIds) {
    // Canonical scope: every alias id of the shop. Unknown filter => no
    // rows rather than silently showing all.
    const ids = selectedIds.length ? selectedIds : ['__none__'];
    const placeholders = ids.map((id) => { params.push(id); return `$${params.length}`; });
    where.push(`ps.account_id::text IN (${placeholders.join(', ')})`);
  }

  if (filters.search?.trim()) {
    add('(ps.sku ILIKE ? OR ps.title ILIKE ?)', `%${filters.search.trim()}%`);
    // second placeholder reuses same param index
    where[where.length - 1] = where[where.length - 1].replace(
      'ps.title ILIKE ?', `ps.title ILIKE $${params.length}`);
  }

  const rows = await sql(
    `SELECT ps.*, a.name AS account_name
       FROM product_skus ps
       LEFT JOIN accounts a ON a.id::text = ps.account_id::text
      WHERE ${where.join(' AND ')}
      ORDER BY ps.platform ASC, a.name ASC, ps.product_type ASC, ps.sku ASC
      LIMIT 1000`,
    params,
  );

  // Cross-filtered counts: each dimension respects the other filters + search.
  const countRows = await sql`
    SELECT platform, product_type, account_id::text AS account_id, sku, title
      FROM product_skus
     WHERE product_type IN ('bottle','juicer','makhana')`;
  const selectedIdSet = selectedIds ? new Set(selectedIds) : null;
  const query = filters.search?.trim().toLowerCase() || '';
  const matches = (c: any, except: 'platform' | 'type' | 'account' | 'none') => {
    if (except !== 'platform' && platform && c.platform !== platform) return false;
    if (except !== 'type' && type && c.product_type !== type) return false;
    if (except !== 'account' && selectedIdSet && !selectedIdSet.has(c.account_id)) return false;
    if (query && !`${c.sku || ''} ${c.title || ''}`.toLowerCase().includes(query)) return false;
    return true;
  };
  const byPlatform: Record<string, number> = {};
  const byType: Record<string, number> = {};
  const byShop: Record<string, number> = {};
  let total = 0;
  for (const c of countRows) {
    if (matches(c, 'none')) total += 1;
    if (matches(c, 'platform')) byPlatform[c.platform] = (byPlatform[c.platform] || 0) + 1;
    if (matches(c, 'type')) byType[c.product_type] = (byType[c.product_type] || 0) + 1;
    if (matches(c, 'account')) {
      const account = accounts.find((a) => a.id === c.account_id);
      const key = account ? shopForAccount(account.name).key : 'unmapped';
      byShop[key] = (byShop[key] || 0) + 1;
    }
  }

  return {
    listings: rows.map(mapRow),
    counts: { total, byPlatform, byType, byShop },
    shops: SHOP_DEFS.map((s) => {
      const group = canonicalAccounts.find((a) => a.canonical === s.key);
      return {
        key: s.key,
        label: s.label,
        email: s.email,
        accountId: group?.id || null,
        aliasIds: group?.aliasIds || [],
      };
    }),
  };
}

function validateInput(input: ListingInput): { error?: string; platform?: ListingPlatform; type?: ProductTypeKey } {
  const platform = normalizePlatform(input.platform);
  if (!platform) return { error: `Platform must be one of: ${LISTING_PLATFORMS.join(', ')}` };
  const type = normalizeProductType(input.productType);
  if (!type) return { error: 'Product type must be bottle, juicer or makhana (only these 3 allowed for now)' };
  if (!input.sku?.trim()) return { error: 'SKU is required' };
  return { platform, type };
}

/** Upsert one listing by (account_id, platform, sku). */
export async function upsertListing(input: ListingInput, source = 'manual') {
  const { error, platform, type } = validateInput(input);
  if (error) throw new Error(error);
  await ensureProductListingColumns();
  const accounts = await getAccounts();
  let account = resolveAccount(accounts, input.account);
  if (!account) {
    // Create-or-map: known shop (key/email/label) with no account row yet
    // (e.g. Rehanza Lifestyle / rehanzaofficial@gmail.com) gets its row created
    // by name — accounts table is id + name only, no email column.
    const v = String(input.account || '').trim().toLowerCase();
    const refNorm = v === 'rehanzacollection@gmail.com' ? 'rehanzaofficial@gmail.com' : v;
    const def = SHOP_DEFS.find((d) => d.key === refNorm || d.email === refNorm || d.label.toLowerCase() === refNorm || classifyAccountName(input.account) === d.key);
    if (def) {
      try {
        const [created] = await sql`
          INSERT INTO accounts (name) VALUES (${def.label})
          RETURNING id::text AS id, name`;
        account = created || null;
      } catch (e) {
        console.error('ensure shop account failed:', e);
      }
    }
  }
  if (!account) throw new Error('Account not found — use Rehanza Shop or Rehanza Lifestyle');

  const sku = input.sku.trim();
  const [existing] = await sql`
    SELECT id FROM product_skus
     WHERE account_id::text = ${account.id} AND platform = ${platform}
       AND LOWER(sku) = LOWER(${sku})`;

  const has = (key: keyof ListingInput) => Object.prototype.hasOwnProperty.call(input, key);
  const fields = {
    title: input.title?.trim() || null,
    variant: input.variant?.trim() || null,
    price: input.price ?? null,
    mrp: input.mrp ?? null,
    stock: input.stock ?? null,
    status: input.status?.trim() || null,
    listingUrl: input.listingUrl?.trim() || null,
    imageUrl: input.imageUrl?.trim() || null,
  };

  if (existing) {
    const [row] = await sql`
      UPDATE product_skus SET
        title = CASE WHEN ${has('title')} THEN ${fields.title} ELSE title END,
        product_type = ${type},
        variant = CASE WHEN ${has('variant')} THEN ${fields.variant} ELSE variant END,
        price = CASE WHEN ${has('price')} THEN ${fields.price} ELSE price END,
        mrp = CASE WHEN ${has('mrp')} THEN ${fields.mrp} ELSE mrp END,
        stock = CASE WHEN ${has('stock')} THEN ${fields.stock} ELSE stock END,
        listing_status = COALESCE(${fields.status}, listing_status),
        listing_url = CASE WHEN ${has('listingUrl')} THEN ${fields.listingUrl} ELSE listing_url END,
        image_url = CASE WHEN ${has('imageUrl')} THEN ${fields.imageUrl} ELSE image_url END,
        source = ${source},
        updated_at = NOW()
      WHERE id::text = ${existing.id}
      RETURNING *`;
    return { created: false, row };
  }

  const [row] = await sql`
    INSERT INTO product_skus (
      account_id, sku, title, platform, product_type, variant,
      price, mrp, stock, listing_status, listing_url, image_url, source,
      purchase_cost, packaging_cost, settlement_price,
      total_orders, delivered_orders, return_orders,
      main_product_id, assignment_status, last_discovered_at, created_at, updated_at
    ) VALUES (
      ${account.id}, ${sku}, ${fields.title}, ${platform}, ${type}, ${fields.variant},
      ${fields.price}, ${fields.mrp}, ${fields.stock}, ${fields.status || 'Active'},
      ${fields.listingUrl}, ${fields.imageUrl}, ${source},
      0, 0, 0, 0, 0, 0, NULL, 'manually_assigned', NOW(), NOW(), NOW()
    )
    RETURNING *`;
  return { created: true, row };
}

export async function updateListing(id: string, input: ListingInput) {
  const { error, platform, type } = validateInput(input);
  if (error) throw new Error(error);
  await ensureProductListingColumns();
  const accounts = await getAccounts();
  const account = input.account ? resolveAccount(accounts, input.account) : null;
  if (input.account && !account) throw new Error('Account not found — use Rehanza Shop or Rehanza Lifestyle');
  const [row] = await sql`
    UPDATE product_skus SET
      account_id = COALESCE(${account?.id ?? null}, account_id),
      sku = ${input.sku.trim()},
      title = ${input.title?.trim() || null},
      platform = ${platform},
      product_type = ${type},
      variant = ${input.variant?.trim() || null},
      price = ${input.price ?? null},
      mrp = ${input.mrp ?? null},
      stock = ${input.stock ?? null},
      listing_status = ${input.status?.trim() || 'Active'},
      listing_url = ${input.listingUrl?.trim() || null},
      image_url = ${input.imageUrl?.trim() || null},
      updated_at = NOW()
    WHERE id::text = ${id} AND product_type IN ('bottle','juicer','makhana')
    RETURNING *`;
  if (!row) throw new Error('Listing not found');
  return row;
}

export async function deleteListing(id: string) {
  await ensureProductListingColumns();
  const rows = await sql`
    DELETE FROM product_skus
     WHERE id::text = ${id} AND product_type IN ('bottle','juicer','makhana')
     RETURNING id`;
  return rows.length > 0;
}

/**
 * Bulk import from seller-panel fetch. Expected JSON (seed file
 * ~/workspace/crm-products-listings.json or POST body):
 * {
 *   "listings": [
 *     { "platform": "Meesho", "account": "rehanza.shop@gmail.com",
 *       "productType": "makhana", "sku": "MK-250G", "title": "...",
 *       "variant": "250g", "price": 286, "mrp": 499, "stock": 120,
 *       "status": "Active", "listingUrl": "https://...", "imageUrl": "https://..." }
 *   ]
 * }
 * Upserts by (account, platform, SKU); invalid rows are reported, not fatal.
 */
export async function importListings(items: ListingInput[]) {
  let created = 0;
  let updated = 0;
  const errors: { index: number; sku?: string; error: string }[] = [];
  for (let i = 0; i < items.length; i++) {
    try {
      const result = await upsertListing(items[i], 'panel-import');
      if (result.created) created++; else updated++;
    } catch (e: any) {
      errors.push({ index: i, sku: items[i]?.sku, error: e.message || 'Import failed' });
    }
  }
  return { total: items.length, created, updated, errors };
}

/**
 * Old-products purge (owner order: purane sare products delete).
 * Old = product_skus rows WITHOUT one of the 3 new product types.
 * New listings always survive. main_products (old two-tier grouping) is
 * only deleted when includeMainProducts is explicitly true.
 * allproducts (legacy pricing/inventory table) is NEVER touched here —
 * inventory + dashboard read it; its count is reported for owner decision.
 */
export async function getPurgeCounts() {
  await ensureProductListingColumns();
  const [oldSkus] = await sql`
    SELECT COUNT(*)::int AS count FROM product_skus
     WHERE product_type IS NULL OR product_type NOT IN ('bottle','juicer','makhana')`;
  const [newListings] = await sql`
    SELECT COUNT(*)::int AS count FROM product_skus
     WHERE product_type IN ('bottle','juicer','makhana')`;
  let mainProducts = 0;
  let allProducts = 0;
  try {
    const [r] = await sql`SELECT COUNT(*)::int AS count FROM main_products`;
    mainProducts = r.count;
  } catch { /* table may not exist */ }
  try {
    const [r] = await sql`SELECT COUNT(*)::int AS count FROM allproducts`;
    allProducts = r.count;
  } catch { /* table may not exist */ }
  return { oldSkus: oldSkus.count, newListings: newListings.count, mainProducts, allProducts };
}

export async function purgeOldProducts(includeMainProducts: boolean) {
  await ensureProductListingColumns();
  const before = await getPurgeCounts();
  // AI suggestions pointing at old SKUs first (FK safety), ignore if absent.
  try {
    await sql`
      DELETE FROM ai_product_grouping_suggestions
       WHERE sku_id IN (
         SELECT id FROM product_skus
          WHERE product_type IS NULL OR product_type NOT IN ('bottle','juicer','makhana'))`;
  } catch { /* suggestions table may not exist */ }
  const deleted = await sql`
    DELETE FROM product_skus
     WHERE product_type IS NULL OR product_type NOT IN ('bottle','juicer','makhana')
     RETURNING id`;
  let deletedMain = 0;
  if (includeMainProducts) {
    try {
      const rows = await sql`DELETE FROM main_products RETURNING id`;
      deletedMain = rows.length;
    } catch { /* table may not exist */ }
  }
  return { before, deletedOldSkus: deleted.length, deletedMainProducts: deletedMain };
}

