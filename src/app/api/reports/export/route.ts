import { sql } from '@/lib/db';
import { getCanonicalAccounts, resolveCanonicalIds, classifyAccountName, canonicalLabel } from '@/lib/account-canonical';
import { NextResponse } from 'next/server';

export const revalidate = 0;

function csvEscape(v: any) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * GET /api/reports/export?type=payouts|expenses|products|sku|tasks
 *   &from=YYYY-MM-DD&to=YYYY-MM-DD&accountId=&platform=&productType=
 * CSV download. PDF uses the same data with format=json. Unsupported filters return 400 instead of being ignored.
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

    const supported: Record<string, string[]> = {
      payouts: ['from', 'to', 'accountId', 'platform'],
      expenses: ['from', 'to'],
      products: ['accountId', 'platform', 'productType'],
      sku: ['accountId', 'platform', 'productType'],
      tasks: ['from', 'to'],
    };
    if (!supported[type]) {
      return NextResponse.json({ success: false, message: 'Unknown report type' }, { status: 400 });
    }
    const supplied = { from, to, accountId, platform, productType };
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

    // Canonical scope (QA-02): a selected shop covers its alias account
    // ids; no account filter keeps the old all-accounts behaviour.
    let scopeIds: string[] | null = null;
    if (accountId && ['payouts', 'products', 'sku'].includes(type)) {
      try {
        const resolved = resolveCanonicalIds(await getCanonicalAccounts(), accountId);
        scopeIds = resolved.length ? resolved : [accountId];
      } catch (err) {
        console.error('Canonical account scope failed:', err);
        scopeIds = [accountId];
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
      rows = await sql`
        SELECT a.name AS account, ps.platform, ps.sku, ps.product_type, ps.variant,
               ps.price, ps.mrp, ps.stock, ps.listing_status, ps.listing_url, ps.updated_at
        FROM product_skus ps LEFT JOIN accounts a ON ps.account_id::text = a.id::text
        WHERE (${scopeIds}::text[] IS NULL OR ps.account_id::text = ANY(${scopeIds}))
          AND (${platform}::text IS NULL OR ps.platform = ${platform})
          AND (${productType}::text IS NULL OR ps.product_type = ${productType})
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

    // Canonical account label in the report (alias names read as the shop).
    rows = rows.map((r) => r && 'account' in r
      ? { ...r, account: r.account == null ? r.account : canonicalLabel(classifyAccountName(r.account), r.account) }
      : r);

    // QA-21: the export carries its exact scope so a file can be matched
    // back to the table/filter it came from.
    const scope = { type, from, to, accountId, platform, productType, rowCount: rows.length };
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
    const scopeTag = [platform, from && to ? `${from}_to_${to}` : from || to].filter(Boolean).join('-');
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
