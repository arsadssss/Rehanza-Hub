import { sql } from '@/lib/db';
import { getCanonicalAccounts, resolveCanonicalIds, canonicalShopIds, classifyAccountName, canonicalLabel } from '@/lib/account-canonical';
import { NextResponse } from 'next/server';

export const revalidate = 0;

/** Listing product types shown in the Products UI (listings-service). */
const LISTING_PRODUCT_TYPES = ['bottle', 'juicer', 'makhana'] as const;

function csvEscape(v: any) {
  // Real numbers (incl. negative, e.g. -123) are values, not formulas.
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  let s = v === null || v === undefined ? '' : String(v);
  // DB numeric columns arrive as strings: a plain numeric string keeps
  // its sign; anything else starting with = + - @ tab CR is escaped so
  // a spreadsheet cannot execute it as a formula.
  const plainNumber = /^-?\d+(\.\d+)?$/.test(s);
  if (!plainNumber && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Normalize date cells to ISO YYYY-MM-DD (timestamps keep HH:mm). */
function normalizeDateCell(key: string, v: any) {
  if (v instanceof Date) {
    const iso = v.toISOString();
    return key.endsWith('_at') ? iso.slice(0, 16).replace('T', ' ') : iso.slice(0, 10);
  }
  if (typeof v === 'string') {
    const m = v.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
    if (m) return key.endsWith('_at') ? `${m[1]} ${m[2]}` : m[1];
  }
  return v;
}

/**
 * GET /api/reports/export?type=payouts|expenses|products|sku|tasks
 *   &from=YYYY-MM-DD&to=YYYY-MM-DD&accountId=&platform=&productType=&includeLegacy=1
 * CSV download. PDF uses the same data with format=json. Unsupported filters return 400 instead of being ignored.
 *
 * Products/SKU default to the UI listing scope — product_type IN
 * ('bottle','juicer','makhana') — so the export matches the 251 rows on
 * screen, not the 271 raw product_skus rows (20 blank-type legacy rows).
 * includeLegacy=1 explicitly widens to every row and is labelled in the
 * scope + filename. No accountId means both canonical shops (alias ids
 * included), never raw all-accounts.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'payouts';
    const format = searchParams.get('format') || 'csv';
    const from = searchParams.get('from') || null;
    const to = searchParams.get('to') || null;
    const accountId = searchParams.get('accountId') || null;
    const platform = searchParams.get('platform') || null;
    const productType = searchParams.get('productType') || null;
    const includeLegacyParam = searchParams.get('includeLegacy') || null;
    const includeLegacy = includeLegacyParam === '1' || includeLegacyParam === 'true';

    const supported: Record<string, string[]> = {
      payouts: ['from', 'to', 'accountId', 'platform'],
      expenses: ['from', 'to'],
      products: ['accountId', 'platform', 'productType', 'includeLegacy'],
      sku: ['accountId', 'platform', 'productType', 'includeLegacy'],
      tasks: ['from', 'to'],
    };
    if (!supported[type]) {
      return NextResponse.json({ success: false, message: 'Unknown report type' }, { status: 400 });
    }
    const supplied = { from, to, accountId, platform, productType, includeLegacy: includeLegacyParam };
    const unsupported = Object.entries(supplied)
      .filter(([key, value]) => value && !supported[type].includes(key))
      .map(([key]) => key);
    if (unsupported.length) {
      return NextResponse.json({
        success: false,
        message: `Filter not supported for ${type} report: ${unsupported.join(', ')}`,
      }, { status: 400 });
    }
    const dateOk = (d: string | null) => !d || /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
    if (!dateOk(from) || !dateOk(to) || (from && to && from > to)) {
      return NextResponse.json({ success: false, message: 'Invalid date range' }, { status: 400 });
    }
    if (platform && !['Meesho', 'Flipkart', 'Amazon', 'Myntra'].includes(platform)) {
      return NextResponse.json({ success: false, message: 'Unknown platform' }, { status: 400 });
    }
    if (productType && !LISTING_PRODUCT_TYPES.includes(productType as any)) {
      return NextResponse.json({ success: false, message: 'Unknown product type' }, { status: 400 });
    }
    if (includeLegacyParam && !includeLegacy) {
      return NextResponse.json({ success: false, message: 'includeLegacy must be 1' }, { status: 400 });
    }
    // Legacy rows only widen the export when no single type is chosen.
    const effectiveIncludeLegacy = includeLegacy && !productType
      && (type === 'products' || type === 'sku');

    // Canonical scope (QA-02 + R-02): a selected shop covers its alias
    // account ids; no account filter means BOTH canonical shops
    // explicitly — never a raw all-accounts scan.
    const accountScoped = ['payouts', 'products', 'sku'].includes(type);
    let scopeIds: string[] | null = null;
    let accountLabel: string | null = null;
    if (accountScoped) {
      const canonicalAccounts = await getCanonicalAccounts();
      if (accountId) {
        const resolved = resolveCanonicalIds(canonicalAccounts, accountId);
        scopeIds = resolved.length ? resolved : [accountId];
        const group = canonicalAccounts.find((a) => a.aliasIds.some((id) => scopeIds!.includes(id)));
        accountLabel = group?.label || 'Selected account';
      } else {
        scopeIds = canonicalShopIds(canonicalAccounts);
        accountLabel = 'Both Accounts';
        if (!scopeIds.length) {
          return NextResponse.json(
            { success: false, message: 'Canonical accounts unavailable — report scope cannot be resolved' },
            { status: 500 },
          );
        }
      }
    }

    let rows: any[] = [];
    if (type === 'payouts') {
      rows = await sql`
        SELECT pp.payout_date AS date, a.name AS account, pp.platform, pp.amount, pp.reference
        FROM platform_payouts pp JOIN accounts a ON pp.account_id = a.id
        WHERE pp.is_deleted = false
          AND (${from}::date IS NULL OR pp.payout_date >= ${from}::date)
          AND (${to}::date IS NULL OR pp.payout_date <= ${to}::date)
          AND (${scopeIds}::text[] IS NULL OR pp.account_id::text = ANY(${scopeIds}))
          AND (${platform}::text IS NULL OR pp.platform = ${platform})
        ORDER BY pp.payout_date ASC`;
    } else if (type === 'expenses') {
      rows = await sql`
        SELECT e.expense_date AS date, e.description, e.amount, u.name AS added_by
        FROM business_expenses e LEFT JOIN users u ON e.created_by = u.id
        WHERE e.is_deleted = false
          AND (${from}::date IS NULL OR e.expense_date >= ${from}::date)
          AND (${to}::date IS NULL OR e.expense_date <= ${to}::date)
        ORDER BY e.expense_date ASC`;
    } else if (type === 'products' || type === 'sku') {
      // Default = UI listing scope (251): bottle/juicer/makhana only.
      // includeLegacy=1 drops the type predicate (271 incl. blank-type
      // legacy rows) — read-only either way, nothing is deleted.
      rows = await sql`
        SELECT a.name AS account, ps.platform, ps.sku, ps.product_type, ps.variant,
               ps.price, ps.mrp, ps.stock, ps.listing_status, ps.listing_url, ps.updated_at
        FROM product_skus ps LEFT JOIN accounts a ON ps.account_id::text = a.id::text
        WHERE ps.account_id::text = ANY(${scopeIds})
          AND (${platform}::text IS NULL OR ps.platform = ${platform})
          AND (${productType}::text IS NULL OR ps.product_type = ${productType})
          AND (${effectiveIncludeLegacy}::boolean OR ${productType}::text IS NOT NULL
               OR ps.product_type IN ('bottle', 'juicer', 'makhana'))
        ORDER BY a.name, ps.platform, ps.sku`;
    } else if (type === 'tasks') {
      rows = await sql`
        SELECT t.task_date AS date, t.task_name AS title, t.status, u.name AS assignee
        FROM tasks t LEFT JOIN users u ON t.created_by = u.id
        WHERE t.is_deleted = false
          AND (${from}::date IS NULL OR t.task_date >= ${from}::date)
          AND (${to}::date IS NULL OR t.task_date <= ${to}::date)
        ORDER BY t.task_date ASC`;
    }

    // Canonical account label in the report (alias names read as the shop);
    // date cells normalized to ISO YYYY-MM-DD so CSV and PDF agree.
    rows = rows.map((r) => {
      if (!r) return r;
      const out: any = {};
      for (const [key, value] of Object.entries(r)) {
        out[key] = key === 'account' && value != null
          ? canonicalLabel(classifyAccountName(value), value as string)
          : normalizeDateCell(key, value);
      }
      return out;
    });

    // QA-21 + R-03: the export carries its exact EFFECTIVE scope (labels
    // included) so CSV filename and PDF subtitle are built from what was
    // actually applied, never from unsupported local UI fields.
    const platformScoped = ['payouts', 'products', 'sku'].includes(type);
    const productScoped = type === 'products' || type === 'sku';
    const scope = {
      type,
      from: supported[type].includes('from') ? from : null,
      to: supported[type].includes('to') ? to : null,
      dated: supported[type].includes('from'),
      accountId: accountScoped ? accountId : null,
      accountLabel,
      platform: platformScoped ? platform : null,
      platformLabel: platformScoped ? (platform || 'All Platforms') : null,
      productType: productScoped ? productType : null,
      includeLegacy: effectiveIncludeLegacy,
      productTypeLabel: productScoped
        ? (productType || (effectiveIncludeLegacy ? 'All Types incl. Legacy' : 'Bottle / Juicer / Makhana'))
        : null,
      rowCount: rows.length,
    };
    if (format === 'json') return NextResponse.json({ success: true, type, scope, rows });

    const knownCols: Record<string, string[]> = {
      payouts: ['date', 'account', 'platform', 'amount', 'reference'],
      expenses: ['date', 'description', 'amount', 'added_by'],
      products: ['account', 'platform', 'sku', 'product_type', 'variant', 'price', 'mrp', 'stock', 'listing_status', 'listing_url', 'updated_at'],
      sku: ['account', 'platform', 'sku', 'product_type', 'variant', 'price', 'mrp', 'stock', 'listing_status', 'listing_url', 'updated_at'],
      tasks: ['date', 'title', 'status', 'assignee'],
    };
    const cols = rows.length ? Object.keys(rows[0]) : knownCols[type];
    const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => csvEscape(r[c])).join(','))].join('\n');
    const scopeTag = [
      platformScoped ? platform : null,
      productScoped ? productType : null,
      effectiveIncludeLegacy ? 'incl-legacy' : null,
      scope.from && scope.to ? `${scope.from}_to_${scope.to}` : scope.from || scope.to,
    ].filter(Boolean).join('-');
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="rehanza-${type}-report${scopeTag ? `-${scopeTag}` : ''}.csv"`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: 'Report failed', error: error.message }, { status: 500 });
  }
}
