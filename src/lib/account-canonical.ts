import { sql } from '@/lib/db';

/**
 * Canonical account resolver (QA-01, audit batch 1).
 *
 * The accounts table carries only id + name, and the same shop can sit
 * under an alias name (e.g. the Lifestyle listings live on an account
 * named "RehanzaHome" / "rehanzacollection", not "Rehanza Lifestyle").
 * Strict name filters (`LOWER(name) IN ('rehanza', 'rehanza shop',
 * 'rehanza lifestyle')`) silently dropped that account everywhere —
 * Products showed Lifestyle 0 of 251, Payouts/Reports had no Lifestyle.
 *
 * This module is the ONE place that maps an account name to a canonical
 * shop. Server-only (imports the DB client); client code uses the
 * `canonical` / `label` / `aliasIds` fields returned by /api/accounts.
 *
 * No account rows are merged, deleted or reassigned here — grouping is
 * read-side only: a canonical shop's scope is the set of its account ids.
 */

export type CanonicalAccountKey = 'shop' | 'lifestyle' | 'unmapped';

export const CANONICAL_LABELS: Record<Exclude<CanonicalAccountKey, 'unmapped'>, string> = {
  shop: 'Rehanza Shop',
  lifestyle: 'Rehanza Lifestyle',
};

/** Alias names per canonical shop, in normalized form (see below). */
const ALIASES: Record<Exclude<CanonicalAccountKey, 'unmapped'>, string[]> = {
  shop: ['rehanza', 'rehanza shop'],
  lifestyle: [
    'rehanza lifestyle',
    'lifestyle',
    'rehanza home',
    'rehanzahome',
    'rehanza collection',
    'rehanzacollection',
  ],
};

/**
 * Normalize an account name for matching: lowercase, every run of
 * non-alphanumerics becomes one space, trimmed. "Rehanza-Home " and
 * "rehanza  home" both become "rehanza home"; "RehanzaHome" stays
 * "rehanzahome" (listed as its own alias).
 */
export function normalizeAccountName(name: unknown): string {
  return String(name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Classify an account name: shop / lifestyle / unmapped (incl. cosmetics). */
export function classifyAccountName(name: unknown): CanonicalAccountKey {
  const normalized = normalizeAccountName(name);
  if (!normalized) return 'unmapped';
  const compact = normalized.replace(/\s+/g, '');
  for (const key of ['shop', 'lifestyle'] as const) {
    if (ALIASES[key].includes(normalized) || ALIASES[key].includes(compact)) return key;
  }
  return 'unmapped';
}

/** Display label for a canonical key; unmapped keeps the original name. */
export function canonicalLabel(key: CanonicalAccountKey, originalName?: string): string {
  if (key === 'unmapped') return (originalName || '').trim() || 'Unmapped account';
  return CANONICAL_LABELS[key];
}

export interface AccountRowLike {
  id: string;
  name: string;
}

export interface CanonicalAccount {
  /** Primary account id (exact canonical name preferred, then name/id order). */
  id: string;
  /** Canonical display label ("Rehanza Shop" / "Rehanza Lifestyle" / original). */
  name: string;
  label: string;
  canonical: CanonicalAccountKey;
  unmapped: boolean;
  /** Original DB name of the primary account row. */
  accountName: string;
  /** Every account id in this canonical group, primary first — the data scope. */
  aliasIds: string[];
  /** Every account row in this group, primary first. */
  aliases: AccountRowLike[];
}

/** Exact-name preference so the primary id is stable across alias rows. */
function primaryRank(key: CanonicalAccountKey, name: string): number {
  const normalized = normalizeAccountName(name);
  if (key === 'shop') return normalized === 'rehanza shop' ? 0 : normalized === 'rehanza' ? 1 : 2;
  if (key === 'lifestyle') return normalized === 'rehanza lifestyle' ? 0 : 1;
  return 0;
}

/**
 * Group account rows into canonical shops. Shop and Lifestyle each appear
 * once (aliases folded into `aliasIds`); every unmapped account stays its
 * own entry, flagged `unmapped`, so nothing is hidden or silently merged.
 * Order: Shop, Lifestyle, then unmapped by name.
 */
export function groupCanonicalAccounts(rows: AccountRowLike[]): CanonicalAccount[] {
  const groups = new Map<string, { key: CanonicalAccountKey; rows: AccountRowLike[] }>();
  for (const row of rows || []) {
    if (!row?.id) continue;
    const key = classifyAccountName(row.name);
    const groupKey = key === 'unmapped' ? `unmapped:${row.id}` : key;
    const group = groups.get(groupKey) || { key, rows: [] };
    group.rows.push({ id: String(row.id), name: String(row.name ?? '') });
    groups.set(groupKey, group);
  }

  const order: Record<CanonicalAccountKey, number> = { shop: 0, lifestyle: 1, unmapped: 2 };
  return [...groups.values()]
    .map(({ key, rows: groupRows }) => {
      const sorted = [...groupRows].sort((a, b) =>
        primaryRank(key, a.name) - primaryRank(key, b.name) ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id));
      const primary = sorted[0];
      const label = canonicalLabel(key, primary.name);
      return {
        id: primary.id,
        name: label,
        label,
        canonical: key,
        unmapped: key === 'unmapped',
        accountName: primary.name,
        aliasIds: sorted.map((r) => r.id),
        aliases: sorted,
      };
    })
    .sort((a, b) =>
      order[a.canonical] - order[b.canonical] || a.label.localeCompare(b.label));
}

/**
 * SQL CASE expression classifying a name column the same way
 * classifyAccountName does, for queries that must filter in SQL.
 * Alias literals come from the constants above (no user input).
 * Usage: `WHERE ${canonicalAccountCaseSql('a.name')} IN ('shop','lifestyle')`
 * inside a plain query string passed to sql(query, params).
 */
export function canonicalAccountCaseSql(nameColumn: string): string {
  const normalized = `TRIM(REGEXP_REPLACE(LOWER(COALESCE(${nameColumn}, '')), '[^a-z0-9]+', ' ', 'g'))`;
  const compact = `REPLACE(${normalized}, ' ', '')`;
  const inList = (aliases: string[]) =>
    aliases.map((a) => `'${a.replace(/'/g, "''")}'`).join(', ');
  return `CASE
    WHEN ${normalized} IN (${inList(ALIASES.shop)}) OR ${compact} IN (${inList(ALIASES.shop)}) THEN 'shop'
    WHEN ${normalized} IN (${inList(ALIASES.lifestyle)}) OR ${compact} IN (${inList(ALIASES.lifestyle)}) THEN 'lifestyle'
    ELSE 'unmapped' END`;
}

/** All accounts from the DB, grouped canonically. */
export async function getCanonicalAccounts(): Promise<CanonicalAccount[]> {
  const rows = await sql`SELECT id::text AS id, name FROM accounts ORDER BY name ASC`;
  return groupCanonicalAccounts(rows as AccountRowLike[]);
}

/** Ids of both canonical shops (Shop + Lifestyle, aliases included). */
export function canonicalShopIds(accounts: CanonicalAccount[]): string[] {
  return accounts.filter((a) => !a.unmapped).flatMap((a) => a.aliasIds);
}

/**
 * Expand account ids to their full canonical scope: selecting the primary
 * Lifestyle id also covers data stored under its alias account ids.
 * Unknown ids pass through unchanged; unmapped accounts stay single.
 */
export function expandToCanonicalIds(
  accounts: CanonicalAccount[],
  ids: string[],
): string[] {
  const expanded: string[] = [];
  for (const id of ids || []) {
    const group = accounts.find((a) => a.aliasIds.includes(String(id)));
    for (const scopedId of group ? group.aliasIds : [String(id)]) {
      if (!expanded.includes(scopedId)) expanded.push(scopedId);
    }
  }
  return expanded;
}

/**
 * Resolve an account reference to scoped account ids.
 * ref: 'all' (both shops), 'shop' / 'lifestyle' / 'unmapped',
 * a canonical label, an alias name, or an account id.
 * Returns [] when nothing matches — callers must not fall back to "all".
 */
export function resolveCanonicalIds(
  accounts: CanonicalAccount[],
  ref: string | null | undefined,
): string[] {
  if (!ref || ref === 'all') return canonicalShopIds(accounts);
  if (ref === 'unmapped') return accounts.filter((a) => a.unmapped).flatMap((a) => a.aliasIds);
  const byKey = accounts.find((a) => a.canonical === ref);
  if (byKey) return [...byKey.aliasIds];
  const byId = accounts.find((a) => a.aliasIds.includes(String(ref)));
  if (byId) return [...byId.aliasIds];
  const key = classifyAccountName(ref);
  if (key !== 'unmapped') {
    const group = accounts.find((a) => a.canonical === key);
    if (group) return [...group.aliasIds];
  }
  return [];
}
